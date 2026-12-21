require "test_helper"

class TaskCompletionTest < ActiveSupport::TestCase
  setup do
    @user = User.create!(kind: "guest", last_online_at: Time.current)
    @task = @user.tasks.create!(title: "Estudar Ruby", category: "estudo", time_zone: "UTC")
  end

  test "subtask_cancel_reopen_cannot_mint" do
    checklist = 4.times.map do |index|
      { "id" => SecureRandom.uuid, "title" => "Passo #{index + 1}", "estimate_minutes" => nil,
        "completed" => index.zero? }
    end
    @task.update_columns(subtasks: checklist, subtasks_revision: 1)

    assert_equal 1, @task.subtasks.count { |step| step.fetch("completed") }
    assert_equal "pending", @task.status
    assert_no_difference("TaskReward.count") do
      assert_raises(Tasks::Change::Conflict) { transition(:complete) }
    end
    assert_equal "pending", @task.reload.status
    assert_equal 0, @task.lock_version
    assert_equal checklist, @task.subtasks

    first = transition(:complete, allow_open_steps: true)
    assert_equal "granted", first.fetch(:outcome)
    assert_equal checklist, first.fetch(:task).subtasks
    assert_equal "reopened", transition(:reopen).fetch(:outcome)
    assert_equal "pending", @task.reload.status

    @task.update!(title: "Revisar o capítulo", category: "projetos")
    assert_no_difference("TaskReward.count") do
      second = transition(:complete, allow_open_steps: true)
      assert_equal "already_granted", second.fetch(:outcome)
      assert_equal first.fetch(:reward).as_receipt, second.fetch(:reward).as_receipt
    end
    assert_equal "Estudar Ruby", @user.task_rewards.sole.task_title
  end

  test "checklist writes advance their own revision without settling a task" do
    step = { "id" => SecureRandom.uuid, "title" => "  Ler o capítulo  ", "estimate_minutes" => 5,
             "completed" => true }
    assert_no_difference("TaskReward.count") do
      Tasks::ReplaceSubtasks.call(user: @user, id: @task.id, expected_revision: 0, subtasks: [step])
    end
    @task.reload
    assert_equal 1, @task.subtasks_revision
    assert_equal 0, @task.lock_version
    assert_equal "pending", @task.status
    assert_equal [step.merge("title" => "Ler o capítulo")], @task.subtasks

    assert_raises(Tasks::Change::Conflict) do
      Tasks::ReplaceSubtasks.call(user: @user, id: @task.id, expected_revision: 0, subtasks: [])
    end
    assert_raises(Tasks::Attributes::InvalidInput) do
      Tasks::ReplaceSubtasks.call(user: @user, id: @task.id, expected_revision: 1, subtasks: [step, step])
    end
    assert_raises(Tasks::Attributes::InvalidInput) do
      Tasks::ReplaceSubtasks.call(user: @user, id: @task.id, expected_revision: 1,
                                 subtasks: [step.merge("title" => " \u00a0 ")])
    end
    assert_equal 1, @task.reload.subtasks_revision

    transition(:complete)
    assert_raises(Tasks::Change::Conflict) do
      Tasks::ReplaceSubtasks.call(user: @user, id: @task.id, expected_revision: 1, subtasks: [])
    end
  end

  test "an interrupted grant rolls back the task status" do
    reject_grant = -> { throw :abort }
    TaskReward.set_callback(:create, :before, reject_grant)

    assert_no_difference("TaskReward.count") do
      assert_raises(ActiveRecord::RecordNotSaved) { transition(:complete) }
    end
    assert_equal "pending", @task.reload.status
    assert_equal 0, @task.lock_version
  ensure
    TaskReward.skip_callback(:create, :before, reject_grant)
  end

  private

  def transition(action, allow_open_steps: false)
    @task.reload
    Tasks::Completion.call(user: @user, id: @task.id, expected_version: @task.lock_version,
                           checklist_revision: @task.subtasks_revision, allow_open_steps: allow_open_steps,
                           action: action)
  end
end
