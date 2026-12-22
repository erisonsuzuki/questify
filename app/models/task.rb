class Task < ApplicationRecord
  self.filter_attributes += %i[title description subtasks reward_snapshot]
  before_create { self.id ||= SecureRandom.uuid }
  belongs_to :user
  normalizes :title, with: ->(value) { value.gsub(/\A[[:space:]\uFEFF]+|[[:space:]\uFEFF]+\z/, "") }
  validates :title, presence: true, length: { maximum: 120 }
  validates :description, length: { maximum: 10_000 }
  validates :category, inclusion: { in: %w[casa autocuidado rotina estudo trabalho exercicio projetos other] }
  validates :priority, inclusion: { in: %w[baixa media alta] }, allow_nil: true
  validates :estimate_minutes, numericality: { only_integer: true, greater_than: 0, less_than_or_equal_to: 2_147_483_647 }, allow_nil: true
  validates :status, inclusion: { in: %w[pending completed] }
  validate :iana_time_zone

  scope :with_reward_snapshot, -> {
    joins("LEFT JOIN task_rewards ON task_rewards.task_id = tasks.id AND task_rewards.user_id = tasks.user_id")
      .select("tasks.*, to_jsonb(task_rewards) AS reward_snapshot")
  }

  def as_task_json
    attributes.slice("id", "title", "description", "category", "time_zone", "estimate_minutes", "priority", "status",
                     "subtasks", "subtasks_revision")
      .merge("due_at" => due_at&.utc&.iso8601(3), "trail_date" => trail_date&.iso8601, "version" => lock_version,
             "archived_at" => archived_at&.utc&.iso8601(3),
             "created_at" => created_at.utc.iso8601(3))
  end

  def as_sync_json
    snapshot = self[:reward_snapshot]
    as_task_json.merge("reward" => snapshot && TaskReward.instantiate(snapshot).as_receipt)
  end

  private

  def iana_time_zone
    TZInfo::Timezone.get(time_zone.to_s)
  rescue TZInfo::InvalidTimezoneIdentifier
    errors.add(:time_zone, "Informe um fuso horário válido.")
  end
end
