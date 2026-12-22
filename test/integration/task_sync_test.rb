require "test_helper"

class TaskSyncTest < ActionDispatch::IntegrationTest
  PATH = "/v1/tasks/sync"

  test "batch_conflict_identity_limits" do
    owner, owner_id = guest
    other, other_id = guest
    create = command(owner_id, "task.create", payload: { title: "Separar os livros" })
    edit = command(owner_id, "task.edit", task_id: create[:entity_id], payload: { title: "Edição no servidor" })
    stale = command(owner_id, "task.edit", task_id: create[:entity_id], payload: { title: "Edição concorrente" })
    followup = command(owner_id, "task.archive", task_id: create[:entity_id], version: 1)
    independent = command(owner_id, "task.create", payload: { title: "Outra tarefa" })

    post_batch(owner, owner_id, [create, create, edit, stale, followup, independent])
    assert_equal 200, owner.response.status
    assert_equal "no-store", owner.response.headers["Cache-Control"]
    results = response_json(owner).fetch("results")
    assert_equal %w[applied already_applied applied conflict blocked applied], results.pluck("outcome")
    assert_equal [create, create, edit, stale, followup, independent].pluck(:event_id), results.pluck("event_id")
    assert_equal results.first.fetch("result"), results.second.fetch("result")
    task = Task.find(create[:entity_id])
    assert_equal "Edição no servidor", task.title
    assert_nil task.archived_at

    changed = create.merge(payload: { title: "Conteúdo diferente" })
    invalid = command(owner_id, "task.edit", task_id: task.id, version: 1, payload: { title: "" })
    post_batch(owner, owner_id, [changed])
    assert_equal "conflict", response_json(owner).fetch("results").sole.fetch("outcome")
    post_batch(owner, owner_id, [invalid])
    assert_equal "rejected", response_json(owner).fetch("results").sole.fetch("outcome")

    taken_id = command(owner_id, "task.create", task_id: task.id, payload: { title: "Mesmo identificador" })
    post_batch(owner, owner_id, [taken_id, nil, independent])
    assert_equal %w[conflict rejected already_applied], response_json(owner).fetch("results").pluck("outcome")

    post_batch(other, owner_id, [edit])
    assert_equal 404, other.response.status
    foreign_object = edit.merge(user_id: other_id)
    [edit, foreign_object].each do |event|
      post_batch(other, other_id, [event])
      result = response_json(other).fetch("results").sole
      assert_equal "rejected", result.fetch("outcome")
      refute result.key?("result")
    end
    assert_equal "Edição no servidor", task.reload.title

    owner.post PATH, params: { user_id: owner_id, events: [edit] }.to_json,
               headers: { "CONTENT_TYPE" => "application/json" }
    assert_equal 403, owner.response.status

    post_batch(owner, owner_id, Array.new(100, create))
    assert_equal 200, owner.response.status
    assert_equal ["already_applied"], response_json(owner).fetch("results").pluck("outcome").uniq
    assert_no_difference("Task.count") do
      post_batch(owner, owner_id, [command(owner_id, "task.create", payload: { title: "Não processar" })] + Array.new(100, create))
    end
    assert_equal 413, owner.response.status

    body = { user_id: owner_id, events: [create] }.to_json.ljust(1.megabyte)
    post_json(owner, PATH, body)
    assert_equal 200, owner.response.status
    assert_no_difference("TaskCommandReceipt.count") { post_json(owner, PATH, "#{body} ") }
    assert_equal 413, owner.response.status
  end

  test "offline completion from two clients converges without another grant" do
    owner, owner_id = guest
    create = command(owner_id, "task.create", payload: { title: "Organizar a mesa", category: "casa" })
    post_batch(owner, owner_id, [create])
    assert_equal 200, owner.response.status
    task_id = create[:entity_id]
    payload = { checklist_revision: 0, allow_open_steps: false }
    first = command(owner_id, "task.complete", task_id: task_id, payload: payload)
    second = command(owner_id, "task.complete", task_id: task_id, payload: payload)

    assert_difference("TaskReward.count", 1) do
      post_batch(owner, owner_id, [first, second, second])
    end
    results = response_json(owner).fetch("results")
    assert_equal %w[applied already_applied already_applied], results.pluck("outcome")
    assert_equal %w[granted already_granted already_granted], results.map { |row| row.dig("result", "outcome") }
    assert_equal [1, 1, 1], results.map { |row| row.dig("result", "task", "version") }
    assert_equal 1, results.map { |row| row.dig("result", "reward") }.uniq.size

    reopen = command(owner_id, "task.reopen", task_id: task_id, version: 1, payload: { checklist_revision: 0 })
    delayed = command(owner_id, "task.complete", task_id: task_id, payload: payload)
    assert_no_difference("TaskReward.count") { post_batch(owner, owner_id, [reopen, delayed]) }
    assert_equal %w[applied conflict], response_json(owner).fetch("results").pluck("outcome")
    assert_equal "pending", Task.find(task_id).status
  end

  test "a bound task snapshot returns only the principal's tasks and settled receipts" do
    owner, owner_id = guest
    other, other_id = guest
    create = command(owner_id, "task.create", payload: { title: "Lavar a louça", category: "casa", trail_date: "2026-12-22" })
    step = { id: SecureRandom.uuid, title: "Copos", estimate_minutes: 5, completed: true }
    checklist = command(owner_id, "task.subtasks.replace", task_id: create[:entity_id], payload: { subtasks: [step] })
    completion = command(owner_id, "task.complete", task_id: create[:entity_id], payload: { checklist_revision: 1, allow_open_steps: false })
    pending = command(owner_id, "task.create", payload: { title: "Arrumar a mesa" })
    post_batch(owner, owner_id, [create, checklist, completion, pending])
    assert_equal 200, owner.response.status

    owner.get "/v1/tasks", params: { user_id: owner_id }
    assert_equal 200, owner.response.status
    assert_equal "no-store", owner.response.headers["Cache-Control"]
    snapshot = response_json(owner)
    assert_equal owner_id, snapshot.fetch("user_id")
    task, pending_task = [create, pending].map do |event|
      snapshot.fetch("tasks").find { |row| row.fetch("id") == event.fetch(:entity_id) }
    end
    assert_equal ["2026-12-22", "completed", 1, 1], task.values_at("trail_date", "status", "version", "subtasks_revision")
    assert_equal [step.stringify_keys], task.fetch("subtasks")
    assert_equal "Bambu", task.dig("reward", "items", 0, "name")
    assert_nil pending_task.fetch("reward")

    other.get "/v1/tasks", params: { user_id: owner_id }
    assert_equal 404, other.response.status
    other.get "/v1/tasks", params: { user_id: other_id }
    assert_equal [], response_json(other).fetch("tasks")
    owner.get "/v1/tasks"
    refute response_json(owner).key?("user_id")
    response_json(owner).fetch("tasks").each { |row| refute row.key?("reward") }
  end

  test "a rate limited event leaves its dependents blocked and unrelated tasks eligible" do
    previous_limit = ENV["TASK_COMPLETION_USER_LIMIT"]
    ENV["TASK_COMPLETION_USER_LIMIT"] = "1"
    owner, owner_id = guest
    first, second, third = %w[Primeira Segunda Terceira].map do |title|
      command(owner_id, "task.create", payload: { title: title })
    end
    post_batch(owner, owner_id, [first, second])
    payload = { checklist_revision: 0, allow_open_steps: false }
    first_done = command(owner_id, "task.complete", task_id: first[:entity_id], payload: payload)
    second_done = command(owner_id, "task.complete", task_id: second[:entity_id], payload: payload)
    followup = command(owner_id, "task.archive", task_id: second[:entity_id], version: 1)
    assert_difference("TaskReward.count", 1) do
      post_batch(owner, owner_id, [first_done, second_done, followup, third])
    end
    assert_equal 200, owner.response.status
    results = response_json(owner).fetch("results")
    assert_equal %w[applied retry blocked applied], results.pluck("outcome")
    assert_equal "rate_limited", results.second.fetch("code")
    assert_operator results.second.fetch("retry_after_seconds"), :>, 0
    refute TaskCommandReceipt.exists?(event_id: second_done[:event_id])
  ensure
    ENV["TASK_COMPLETION_USER_LIMIT"] = previous_limit
  end

  private

  def response_json(connection)
    JSON.parse(connection.response.body)
  end

  def guest
    connection = open_session
    post_json(connection, "/v1/guest", "{}")
    assert_equal 200, connection.response.status
    [connection, response_json(connection).fetch("user").fetch("id")]
  end

  def post_json(connection, path, body)
    connection.get "/v1/bootstrap"
    csrf = response_json(connection).fetch("csrf_token")
    connection.post path, params: body, headers: { "CONTENT_TYPE" => "application/json", "X-CSRF-Token" => csrf }
  end

  def post_batch(connection, user_id, events)
    post_json(connection, PATH, { user_id: user_id, events: events }.to_json)
  end

  def command(user_id, type, task_id: SecureRandom.uuid, version: 0, payload: {})
    {
      schema_version: 1, event_id: SecureRandom.uuid, user_id: user_id, type: type,
      entity_id: task_id, occurred_at: Time.current.utc.iso8601(3), expected_version: version, payload: payload
    }
  end
end
