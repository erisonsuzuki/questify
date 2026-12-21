module Tasks
  module RewardRules
    CATALOG = JSON.parse(Rails.root.join("config/task_reward_rules.json").read, freeze: true)

    def self.grant_attributes(task, rewards)
      category = CATALOG.fetch("categories").fetch(task.category)
      care = category["care"]
      need = care&.fetch("need")
      points = if need
        available = [CATALOG.fetch("care_cap") - rewards.where(care_need: need).sum(:care_points), 0].max
        [care.fetch("points"), available].min
      else
        0
      end
      items = category.fetch("items", []).map { |id| CATALOG.fetch("items").fetch(id) }

      CATALOG.fetch("base").merge(
        "task_id" => task.id, "task_title" => task.title, "category" => task.category,
        "rule_version" => CATALOG.fetch("version"), "awarded_at" => Time.current,
        "care_need" => need, "care_points" => points, "items" => items
      )
    end

    def self.level_for(total_xp)
      level = 1
      while total_xp >= 100 * level
        total_xp -= 100 * level
        level += 1
      end
      level
    end
  end
end
