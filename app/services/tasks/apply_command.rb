module Tasks
  class ApplyCommand
    ENVELOPE = %w[schema_version event_id user_id type entity_id occurred_at expected_version payload].sort.freeze
    PAYLOAD_FIELDS = {
      "task.create" => Attributes::FIELDS, "task.edit" => Attributes::FIELDS,
      "task.archive" => [], "task.restore" => [], "task.delete" => [],
      "task.subtasks.replace" => %w[subtasks],
      "task.complete" => %w[allow_open_steps checklist_revision], "task.reopen" => %w[checklist_revision]
    }.freeze
    LIFECYCLE_ACTIONS = { "task.edit" => :edit, "task.archive" => :archive, "task.restore" => :restore,
                          "task.delete" => :delete }.freeze

    def self.call(user:, id:, command:)
      execute(user: user, id: id, command: command).first
    end

    def self.execute(user:, id:, command:, reconcile_completion: false)
      validate(command, id)
      raise ActiveRecord::RecordNotFound unless command.fetch("user_id") == user.id
      LoginBucket.task_completion!(user_id: user.id) if command.fetch("type") == "task.complete"

      user.with_lock(requires_new: true) do
        receipts = user.task_command_receipts
        event_id = command.fetch("event_id")
        existing = receipts.find_by(event_id: event_id)
        if existing
          raise Change::Conflict unless existing.command.eql?(command)
          next [existing.result, true]
        end

        result, converged = apply(user, id, command, reconcile_completion)
        receipts.create!(event_id: event_id, command: command, result: result)
        [result, converged]
      end
    end

    def self.validate(command, id)
      unless command.is_a?(Hash) && command.keys.sort == ENVELOPE && command["schema_version"].eql?(1) &&
          command["entity_id"] == id && id.is_a?(String) && id.match?(ReplaceSubtasks::UUID) &&
          command["event_id"].is_a?(String) && command["event_id"].match?(ReplaceSubtasks::UUID) &&
          command["user_id"].is_a?(String) && command["user_id"].match?(ReplaceSubtasks::UUID) &&
          command["expected_version"].is_a?(Integer) && command["expected_version"] >= 0 &&
          command["occurred_at"].is_a?(String) && command["occurred_at"].length.between?(20, 35)
        raise Attributes::InvalidInput.new("command")
      end
      Time.iso8601(command.fetch("occurred_at"))

      type = command.fetch("type")
      fields = PAYLOAD_FIELDS[type]
      payload = command.fetch("payload")
      unless fields && payload.is_a?(Hash) && (payload.keys - fields).empty?
        raise Attributes::InvalidInput.new("payload")
      end
      if type == "task.complete" && ![true, false].include?(payload["allow_open_steps"])
        raise Attributes::InvalidInput.new("allow_open_steps")
      end
    rescue ArgumentError
      raise Attributes::InvalidInput.new("occurred_at")
    end

    def self.apply(user, id, command, reconcile_completion)
      type = command.fetch("type")
      version = command.fetch("expected_version")
      payload = command.fetch("payload")

      case type
      when "task.create"
        raise Attributes::InvalidInput.new("expected_version") unless version.zero?
        task = Create.call(user: user, id: id, attributes: payload)
      when "task.subtasks.replace"
        task = ReplaceSubtasks.call(user: user, id: id, expected_revision: version, subtasks: payload["subtasks"])
      when "task.complete", "task.reopen"
        result = Completion.call(user: user, id: id, expected_version: version, checklist_revision: payload["checklist_revision"],
                                 allow_open_steps: payload["allow_open_steps"], action: type == "task.complete" ? :complete : :reopen,
                                 reconcile_completion: reconcile_completion)
        response = { task: result.fetch(:task).as_task_json, outcome: result.fetch(:outcome),
                     reward: result.fetch(:reward)&.as_receipt }
        return [response, result.fetch(:converged, false)]
      else
        task = Change.call(user: user, id: id, expected_version: version, action: LIFECYCLE_ACTIONS.fetch(type), attributes: payload)
      end
      [{ task: task.destroyed? ? nil : task.as_task_json }, false]
    end

    private_class_method :validate, :apply
  end
end
