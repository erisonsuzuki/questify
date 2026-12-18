module Tasks
  class Change
    class Conflict < StandardError; end

    def self.call(user:, id:, expected_version:, action:, attributes: {})
      unless expected_version.is_a?(Integer) && expected_version >= 0
        raise Attributes::InvalidInput.new("expected_version")
      end

      Task.transaction do
        task = user.tasks.lock.find(id)
        raise Conflict unless task.lock_version == expected_version

        case action
        when :edit
          raise Conflict if task.archived_at?
          task.update!(Attributes.normalize(attributes))
        when :archive
          task.update!(archived_at: Time.current) unless task.archived_at?
        when :restore
          task.update!(archived_at: nil) if task.archived_at?
        when :delete
          task.destroy!
        else
          raise ArgumentError, "Unknown task action"
        end
        task
      end
    end
  end
end
