module Tasks
  class ReplaceSubtasks
    UUID = /\A[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\z/
    FIELDS = %w[id title estimate_minutes completed].freeze

    def self.call(user:, id:, expected_revision:, subtasks:)
      unless expected_revision.is_a?(Integer) && expected_revision >= 0
        raise Attributes::InvalidInput.new("subtasks_revision")
      end
      steps = normalize(subtasks)

      user.with_lock do
        task = user.tasks.lock.find(id)
        if task.archived_at? || task.status != "pending" || task.subtasks_revision != expected_revision
          raise Change::Conflict
        end

        # Checklist writes have their own optimistic revision and leave the task version intact.
        task.update_columns(subtasks: steps, subtasks_revision: expected_revision + 1, touch: true)
        task
      end
    end

    def self.normalize(subtasks)
      raise Attributes::InvalidInput.new("subtasks") unless subtasks.is_a?(Array)

      steps = subtasks.map do |step|
        unless step.is_a?(Hash) && step.size == FIELDS.size && FIELDS.all? { |field| step.key?(field) } &&
            step["id"].is_a?(String) && UUID.match?(step["id"]) && step["title"].is_a?(String) &&
            [true, false].include?(step["completed"])
          raise Attributes::InvalidInput.new("subtasks")
        end

        title = Task.normalize_value_for(:title, step["title"])
        raise Attributes::InvalidInput.new("subtasks") unless title.length.between?(1, 120)
        estimate = Attributes.normalize("estimate_minutes" => step["estimate_minutes"])
        step.merge(estimate).merge("title" => title)
      end
      raise Attributes::InvalidInput.new("subtasks") unless steps.pluck("id").uniq.size == steps.size

      steps
    end
    private_class_method :normalize
  end
end
