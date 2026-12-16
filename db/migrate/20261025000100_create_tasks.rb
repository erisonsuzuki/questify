class CreateTasks < ActiveRecord::Migration[8.1]
  def change
    create_table :tasks, id: :uuid do |t|
      t.references :user, type: :uuid, null: false, foreign_key: true
      t.string :title, null: false
      t.text :description, null: false, default: ""
      t.string :category, null: false, default: "other"
      t.datetime :due_at
      t.string :time_zone, null: false
      t.integer :estimate_minutes
      t.string :priority
      t.string :status, null: false, default: "pending"
      t.integer :lock_version, null: false, default: 0
      t.timestamps
    end
    add_check_constraint :tasks, "char_length(btrim(title)) BETWEEN 1 AND 120", name: "tasks_title_length"
    add_check_constraint :tasks, "char_length(description) <= 10000", name: "tasks_description_length"
    add_check_constraint :tasks, "category IN ('casa','autocuidado','rotina','estudo','trabalho','exercicio','projetos','other')", name: "tasks_category"
    add_check_constraint :tasks, "estimate_minutes IS NULL OR estimate_minutes > 0", name: "tasks_estimate"
    add_check_constraint :tasks, "priority IS NULL OR priority IN ('baixa','media','alta')", name: "tasks_priority"
    add_check_constraint :tasks, "status = 'pending'", name: "tasks_status"
    add_check_constraint :tasks, "lock_version >= 0", name: "tasks_version"
    add_index :tasks, [:user_id, :created_at, :id]
  end
end
