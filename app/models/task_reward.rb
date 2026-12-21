class TaskReward < ApplicationRecord
  self.filter_attributes += [:task_title]

  belongs_to :user

  def as_receipt
    {
      task_id: task_id, task_title: task_title, category: category, rule_version: rule_version,
      awarded_at: awarded_at.utc.iso8601(3), xp: xp, leaves: leaves, play_credit: play_credit,
      care: care_need && { "need" => care_need, "points" => care_points },
      items: items
    }
  end
end
