module Tasks
  class Create
    class InvalidInput < StandardError
      attr_reader :field

      def initialize(field)
        @field = field
        super("invalid task input")
      end
    end

    def self.call(user:, attributes:)
      input = attributes.stringify_keys
      title = input.fetch("title", "")
      description = input.fetch("description", "")
      raise InvalidInput.new("title") unless title.is_a?(String)
      raise InvalidInput.new("description") unless description.is_a?(String)
      zone = input.fetch("time_zone", "UTC")
      raise InvalidInput.new("time_zone") unless zone.is_a?(String)
      estimate = input["estimate_minutes"]
      unless estimate.nil? || (estimate.is_a?(Integer) && estimate.between?(1, 2_147_483_647))
        raise InvalidInput.new("estimate_minutes")
      end
      due = input["due_at"]
      unless due.nil?
        unless due.is_a?(String) && due.match?(/\A\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})\z/)
          raise InvalidInput.new("due_at")
        end
        begin
          Date.iso8601(due[0, 10])
          due = Time.iso8601(due).utc
        rescue ArgumentError
          raise InvalidInput.new("due_at")
        end
      end
      user.tasks.create!(title: title, description: description,
        category: input.fetch("category", "other"), due_at: due, time_zone: zone,
        estimate_minutes: estimate, priority: input["priority"])
    end
  end
end
