class AddTaskCompletionAndRewards < ActiveRecord::Migration[8.1]
  def change
    remove_check_constraint :tasks, "status = 'pending'", name: "tasks_status"
    add_check_constraint :tasks, "status IN ('pending', 'completed')", name: "tasks_status"
    add_column :tasks, :subtasks, :jsonb, null: false, default: []
    add_column :tasks, :subtasks_revision, :integer, null: false, default: 0
    add_check_constraint :tasks, "subtasks_revision >= 0", name: "tasks_subtasks_revision"

    create_table :task_rewards, id: :uuid do |t|
      t.references :user, null: false, type: :uuid, foreign_key: true, index: false
      t.uuid :task_id, null: false
      t.string :task_title, null: false
      t.string :category, null: false
      t.string :rule_version, null: false
      t.integer :xp, null: false
      t.integer :leaves, null: false
      t.integer :play_credit, null: false
      t.string :care_need
      t.integer :care_points, null: false, default: 0
      t.jsonb :items, null: false, default: []
      t.datetime :awarded_at, null: false
      t.index [:user_id, :task_id], unique: true
      t.index [:user_id, :awarded_at, :id]
      t.check_constraint "xp >= 0 AND leaves >= 0 AND play_credit >= 0 AND care_points BETWEEN 0 AND 100",
                         name: "task_rewards_nonnegative_grants"
    end
  end
end
