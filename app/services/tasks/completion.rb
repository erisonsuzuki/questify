module Tasks
  class Completion
    def self.call(user:, id:, expected_version:, checklist_revision:, allow_open_steps:, action:)
      { "expected_version" => expected_version, "checklist_revision" => checklist_revision }.each do |field, value|
        raise Attributes::InvalidInput.new(field) unless value.is_a?(Integer) && value >= 0
      end

      user.with_lock do
        task = user.tasks.lock.find(id)
        if task.archived_at? || task.lock_version != expected_version || task.subtasks_revision != checklist_revision
          raise Change::Conflict
        end

        rewards = user.task_rewards
        reward = rewards.find_by(task_id: task.id)
        case action
        when :complete
          raise Change::Conflict unless task.status == "pending"
          if allow_open_steps != true && task.subtasks.any? { |step| !step.fetch("completed") }
            raise Change::Conflict
          end
          task.update!(status: "completed")
          outcome = reward ? "already_granted" : "granted"
          reward ||= rewards.create!(RewardRules.grant_attributes(task, rewards))
        when :reopen
          raise Change::Conflict unless task.status == "completed"
          task.update!(status: "pending")
          outcome = "reopened"
        else
          raise ArgumentError, "Unknown task completion action"
        end
        { task: task, outcome: outcome, reward: reward }
      end
    end
  end
end
