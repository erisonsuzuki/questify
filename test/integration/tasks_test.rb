require "test_helper"

class TasksTest < ActionDispatch::IntegrationTest
  def json_request(connection, method, path, input = {})
    connection.get "/v1/bootstrap"
    csrf = JSON.parse(connection.response.body).fetch("csrf_token")
    connection.public_send(method, path, params: input.to_json, headers: {
      "CONTENT_TYPE" => "application/json", "X-CSRF-Token" => csrf
    })
  end

  def guest
    connection = open_session
    json_request(connection, :post, "/v1/guest")
    assert_equal 200, connection.response.status
    connection
  end

  def attributes
    { title: "Lavar a louça", description: "Copos", category: "casa",
      due_at: "2026-11-01T18:00:00-03:00", time_zone: "America/Sao_Paulo",
      estimate_minutes: 15, priority: "media" }
  end

  test "valid_task_survives_reload_server" do
    connection = guest
    json_request(connection, :post, "/v1/tasks", attributes)
    assert_equal 201, connection.response.status
    created = JSON.parse(connection.response.body).fetch("task")
    assert_equal "pending", created.fetch("status")
    assert_equal "2026-11-01T21:00:00.000Z", created.fetch("due_at")
    assert_equal attributes[:description], created.fetch("description")
    connection.get "/v1/tasks/#{created.fetch('id')}"
    assert_equal created, JSON.parse(connection.response.body).fetch("task")
    assert_equal Time.utc(2026, 11, 1, 21), Task.find(created.fetch("id")).due_at
    assert_equal "no-store", connection.response.headers["Cache-Control"]
  end

  test "invalid_title_writes_nothing_server" do
    connection = guest
    ["", "  ", "\u00A0", "x" * 121].each do |title|
      assert_no_difference("Task.count") do
        json_request(connection, :post, "/v1/tasks", attributes.merge(title: title))
      end
      assert_equal 422, connection.response.status
      assert_equal "invalid_task_title", JSON.parse(connection.response.body).dig("error", "code")
    end
    json_request(connection, :post, "/v1/tasks", attributes.merge(title: "😀" * 120))
    assert_equal 201, connection.response.status
  end

  test "foreign_task_and_forged_owner_are_denied" do
    a, b = guest, guest
    json_request(a, :post, "/v1/tasks", attributes)
    id = JSON.parse(a.response.body).dig("task", "id")
    original_user = Task.find(id).user_id
    a.get "/v1/tasks"
    assert_equal [id], JSON.parse(a.response.body).fetch("tasks").map { |task| task.fetch("id") }
    b.get "/v1/tasks/#{id}"
    assert_equal 404, b.response.status
    b.get "/v1/tasks"
    assert_equal [], JSON.parse(b.response.body).fetch("tasks")
    json_request(b, :post, "/v1/tasks", attributes.merge(user_id: original_user, status: "completed", xp: 900))
    assert_equal 201, b.response.status
    own = Task.find(JSON.parse(b.response.body).dig("task", "id"))
    assert_not_equal original_user, own.user_id
    assert_equal "pending", own.status
  end

  test "invalid_attributes_and_naive_deadlines_write_nothing" do
    connection = guest
    [{ description: "x" * 10_001 }, { category: "inventada" }, { estimate_minutes: 0 },
     { estimate_minutes: 1.5 }, { priority: "urgente" }, { time_zone: "invalid/zone" },
     { due_at: "2026-02-30T18:00:00Z" }, { due_at: "2026-11-01T18:00:00" }].each do |change|
      assert_no_difference("Task.count") { json_request(connection, :post, "/v1/tasks", attributes.merge(change)) }
      assert_equal 422, connection.response.status
    end
  end

  test "edit archive and delete check versions and preserve unrelated task fields" do
    connection = guest
    json_request(connection, :post, "/v1/tasks", attributes)
    id = JSON.parse(connection.response.body).dig("task", "id")
    path = "/v1/tasks/#{id}"

    json_request(connection, :patch, path, title: "Cozinha e louças", expected_version: 0, status: "completed")
    assert_equal 200, connection.response.status
    edited = JSON.parse(connection.response.body).fetch("task")
    assert_equal "Cozinha e louças", edited.fetch("title")
    assert_equal "2026-11-01T21:00:00.000Z", edited.fetch("due_at")
    assert_equal "pending", edited.fetch("status")
    assert_equal 1, edited.fetch("version")

    json_request(connection, :patch, path, title: [], expected_version: 1)
    assert_equal 422, connection.response.status
    json_request(connection, :patch, path, title: "Sem versão")
    assert_equal 422, connection.response.status
    json_request(connection, :post, "#{path}/archive", expected_version: 0)
    assert_equal 409, connection.response.status
    assert_nil Task.find(id).archived_at

    json_request(connection, :post, "#{path}/archive", expected_version: 1)
    assert_equal 200, connection.response.status
    archived = JSON.parse(connection.response.body).fetch("task")
    assert archived.fetch("archived_at")
    assert_equal 2, archived.fetch("version")
    json_request(connection, :patch, path, title: "Arquivada", expected_version: 2)
    assert_equal 409, connection.response.status
    json_request(connection, :delete, path, expected_version: 1)
    assert_equal 409, connection.response.status
    json_request(connection, :delete, path, expected_version: 2)
    assert_equal 204, connection.response.status
    assert_equal "no-store", connection.response.headers["Cache-Control"]
    connection.get path
    assert_equal 404, connection.response.status
    assert_not Task.exists?(id)
  end

  test "lifecycle mutations require task ownership and csrf" do
    owner, other = guest, guest
    json_request(owner, :post, "/v1/tasks", attributes)
    id = JSON.parse(owner.response.body).dig("task", "id")
    path = "/v1/tasks/#{id}"

    [[:patch, path], [:post, "#{path}/archive"], [:delete, path]].each do |method, url|
      json_request(other, method, url, expected_version: 0, title: "Outro usuário")
      assert_equal 404, other.response.status
      owner.public_send(method, url, params: { expected_version: 0 }.to_json,
        headers: { "CONTENT_TYPE" => "application/json" })
      assert_equal 403, owner.response.status
    end

    assert_equal 0, Task.find(id).lock_version
  end

  test "trail date is independent of deadline and archive can be restored" do
    owner, other = guest, guest
    json_request(owner, :post, "/v1/tasks", attributes.merge(due_at: nil, trail_date: "2027-01-02"))
    assert_equal 201, owner.response.status
    task = JSON.parse(owner.response.body).fetch("task")
    assert_equal "2027-01-02", task["trail_date"]
    assert_nil task.fetch("due_at")
    path = "/v1/tasks/#{task.fetch('id')}"
    json_request(owner, :patch, path, expected_version: 0, trail_date: "2027-02-30")
    assert_equal 422, owner.response.status
    json_request(owner, :post, "#{path}/archive", expected_version: 0)
    assert_equal 200, owner.response.status
    json_request(other, :post, "#{path}/restore", expected_version: 1)
    assert_equal 404, other.response.status
    json_request(owner, :post, "#{path}/restore", expected_version: 0)
    assert_equal 409, owner.response.status
    json_request(owner, :post, "#{path}/restore", expected_version: 1)
    assert_equal 200, owner.response.status
    restored = JSON.parse(owner.response.body).fetch("task")
    assert_nil restored.fetch("archived_at")
    assert_equal "2027-01-02", restored.fetch("trail_date")
    assert_equal 2, restored.fetch("version")
  end

  test "session_verification_and_csrf_guards_remain_enforced" do
    connection = open_session
    json_request(connection, :post, "/v1/tasks", attributes)
    assert_equal 401, connection.response.status
    user = User.create!(kind: "account", last_online_at: Time.current)
    account = Account.create!(user: user, email: "tasks@example.com", password: "foundation-password-123")
    json_request(connection, :post, "/v1/login", email: account.email, password: "foundation-password-123")
    json_request(connection, :post, "/v1/tasks", attributes)
    assert_equal 403, connection.response.status
    account.update!(verified_at: Time.current)
    json_request(connection, :post, "/v1/tasks", attributes)
    assert_equal 201, connection.response.status
    connection.post "/v1/tasks", params: attributes.to_json, headers: { "CONTENT_TYPE" => "application/json" }
    assert_equal 403, connection.response.status
    connection.get "/v1/bootstrap"
    token = JSON.parse(connection.response.body).fetch("csrf_token")
    connection.post "/v1/tasks", params: attributes.to_json, headers: {
      "CONTENT_TYPE" => "application/json", "X-CSRF-Token" => token, "HTTP_ORIGIN" => "https://attacker.example"
    }
    assert_equal 403, connection.response.status
  end

  test "reward history is private and reflects unique settled progression" do
    owner, other = guest, guest
    json_request(owner, :post, "/v1/tasks", attributes.merge(category: "trabalho", title: "Programar em Ruby"))
    task_id = JSON.parse(owner.response.body).dig("task", "id")
    task = Task.find(task_id)
    user = task.user

    settle = ->(record) {
      Tasks::Completion.call(user: user, id: record.id, expected_version: record.lock_version,
                             checklist_revision: 0, allow_open_steps: false, action: :complete)
    }
    settle.call(task)
    8.times { |i| settle.call(user.tasks.create!(title: "Tarefa #{i + 1}", time_zone: "UTC")) }

    owner.get "/v1/tasks/rewards"
    assert_equal 200, owner.response.status
    assert_equal "no-store", owner.response.headers["Cache-Control"]
    progress = JSON.parse(owner.response.body)
    assert_equal [90, 1], progress.values_at("total_xp", "level")
    assert_equal 9, progress.fetch("rewards").size

    51.times { |i| settle.call(user.tasks.create!(title: "Tarefa #{i + 10}", time_zone: "UTC")) }
    task.reload.destroy!
    owner.get "/v1/tasks/rewards"
    assert_equal 200, owner.response.status
    progress = JSON.parse(owner.response.body)
    assert_equal [600, 4], progress.values_at("total_xp", "level")
    assert_equal 60, progress.fetch("rewards").size
    programming = progress.fetch("rewards").find { |receipt| receipt.fetch("task_id") == task_id }
    assert_equal "Programar em Ruby", programming.fetch("task_title")
    assert_equal({ "need" => "fun", "points" => 10 }, programming.fetch("care"))
    assert_equal ["Teclado mini", "tool", "common", "any", 1],
      programming.fetch("items").sole.values_at("name", "type", "rarity", "class_context", "quantity")
    assert_equal 1, programming.fetch("play_credit")

    other.get "/v1/tasks/rewards"
    assert_equal 200, other.response.status
    assert_equal({ "rewards" => [], "total_xp" => 0, "level" => 1 }, JSON.parse(other.response.body))
    anonymous = open_session
    anonymous.get "/v1/tasks/rewards"
    assert_equal 401, anonymous.response.status
  end

  test "browser task commands settle once and reject changed or foreign events" do
    owner, other = guest, guest
    owner.get "/v1/bootstrap"
    user_id = JSON.parse(owner.response.body).dig("user", "id")
    task_id = SecureRandom.uuid
    url = "/v1/tasks/#{task_id}/commands"
    send_command = ->(kind, payload, version = 0) do
      event = {
        schema_version: 1, event_id: SecureRandom.uuid, user_id: user_id, type: kind,
        entity_id: task_id, occurred_at: Time.current.utc.iso8601(3), expected_version: version, payload: payload
      }
      json_request(owner, :post, url, event)
      event
    end

    send_command.call("task.create", attributes)
    assert_equal 200, owner.response.status
    step = { id: SecureRandom.uuid, title: "Separar os copos", estimate_minutes: nil, completed: true }
    send_command.call("task.subtasks.replace", { subtasks: [step] })
    assert_equal 200, owner.response.status
    completion = send_command.call("task.complete", { checklist_revision: 1, allow_open_steps: false })
    assert_equal 200, owner.response.status
    first = JSON.parse(owner.response.body)
    assert_equal "granted", first.fetch("outcome")
    assert_equal "completed", first.dig("task", "status")
    assert_equal "Bambu", first.dig("reward", "items", 0, "name")

    assert_no_difference("TaskReward.count") do
      json_request(owner, :post, url, completion)
      assert_equal 200, owner.response.status
      assert_equal first, JSON.parse(owner.response.body)
      json_request(owner, :post, url, completion.merge(payload: { checklist_revision: 0, allow_open_steps: true }))
      assert_equal 409, owner.response.status
      json_request(other, :post, url, completion)
      assert_equal 404, other.response.status
    end
  end
end
