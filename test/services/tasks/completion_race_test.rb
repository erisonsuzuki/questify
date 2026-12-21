require "test_helper"

class TaskCompletionRaceTest < ActiveSupport::TestCase
  self.use_transactional_tests = false

  test "completion_race_atomic_once" do
    user = User.create!(kind: "guest", last_online_at: Time.current)
    task = user.tasks.create!(title: "Lavar a louça", category: "casa", time_zone: "UTC")
    ready = Queue.new
    start = Queue.new
    workers = 2.times.map do
      Thread.new do
        Task.with_connection do
          ready.push(true)
          start.pop
          Tasks::Completion.call(user: User.find(user.id), id: task.id, expected_version: 0,
                                 checklist_revision: 0, allow_open_steps: false, action: :complete).fetch(:outcome)
        rescue Tasks::Change::Conflict
          "conflict"
        end
      end
    end
    2.times { ready.pop }
    2.times { start.push(true) }

    assert_equal %w[conflict granted], workers.map(&:value).sort
    assert_equal "completed", task.reload.status
    assert_equal 1, task.lock_version
    reward = user.task_rewards.sole
    assert_equal [10, 5, 1], [reward.xp, reward.leaves, reward.play_credit]
    assert_equal({ "need" => "food", "points" => 10 }, reward.as_receipt.fetch(:care))
    assert_equal ["bambu"], reward.as_receipt.fetch(:items).pluck("id")
  ensure
    if user
      TaskReward.where(user: user).delete_all
      Task.where(user: user).delete_all
      User.find(user.id).destroy!
    end
  end
end
