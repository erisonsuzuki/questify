module Tasks
  class SyncBatch
    def self.call(user:, events:)
      blocked_tasks = Set.new
      events.map do |event|
        task_id = event.is_a?(Hash) ? event["entity_id"] : nil
        event_id = event.is_a?(Hash) ? event["event_id"] : nil
        event_id = nil unless event_id.is_a?(String) && ReplaceSubtasks::UUID.match?(event_id)

        outcome = if blocked_tasks.include?(task_id)
          { outcome: "blocked", code: "task_predecessor_failed" }
        else
          apply(user, task_id, event)
        end
        if task_id.is_a?(String) && event.is_a?(Hash) && event["user_id"] == user.id && outcome.key?(:code)
          blocked_tasks.add(task_id)
        end
        outcome.merge(event_id: event_id)
      end
    end

    def self.apply(user, task_id, event)
      result, already_applied = ApplyCommand.execute(user: user, id: task_id, command: event, reconcile_completion: true)
      { outcome: already_applied ? "already_applied" : "applied", result: result }
    rescue Attributes::InvalidInput, ActiveRecord::RecordInvalid
      { outcome: "rejected", code: "invalid_task_command" }
    rescue ActiveRecord::RecordNotFound
      { outcome: "rejected", code: "not_found" }
    rescue Change::Conflict, ActiveRecord::RecordNotUnique
      { outcome: "conflict", code: "task_conflict" }
    rescue LoginBucket::Limited => error
      { outcome: "retry", code: "rate_limited", retry_after_seconds: error.retry_after }
    end

    private_class_method :apply
  end
end
