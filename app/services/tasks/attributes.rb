module Tasks
  module Attributes
    FIELDS = %w[title description category due_at time_zone estimate_minutes priority].freeze

    class InvalidInput < StandardError
      attr_reader :field

      def initialize(field)
        @field = field
        super("invalid task input")
      end
    end

    def self.normalize(attributes)
      attributes.stringify_keys.slice(*FIELDS).to_h do |field, value|
        case field
        when "due_at"
          value = deadline(value)
        when "estimate_minutes"
          unless value.nil? || (value.is_a?(Integer) && value.between?(1, 2_147_483_647))
            raise InvalidInput.new(field)
          end
        when "priority"
          raise InvalidInput.new(field) unless value.nil? || value.is_a?(String)
        else
          raise InvalidInput.new(field) unless value.is_a?(String)
        end
        [field, value]
      end
    end

    def self.deadline(value)
      return if value.nil?
      unless value.is_a?(String) && value.match?(/\A\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})\z/)
        raise InvalidInput.new("due_at")
      end
      Date.iso8601(value[0, 10])
      Time.iso8601(value).utc
    rescue ArgumentError
      raise InvalidInput.new("due_at")
    end
    private_class_method :deadline
  end
end
