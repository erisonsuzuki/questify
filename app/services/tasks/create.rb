module Tasks
  class Create
    def self.call(user:, attributes:)
      user.tasks.create!({ "time_zone" => "UTC" }.merge(Attributes.normalize(attributes)))
    end
  end
end
