module Tasks
  class Create
    def self.call(user:, attributes:, id: nil)
      user.tasks.create!(Attributes.normalize(attributes).reverse_merge("id" => id, "time_zone" => "UTC"))
    end
  end
end
