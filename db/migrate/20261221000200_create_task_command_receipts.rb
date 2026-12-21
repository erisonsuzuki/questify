class CreateTaskCommandReceipts < ActiveRecord::Migration[8.1]
  def change
    create_table :task_command_receipts, id: :uuid do |t|
      t.references :user, null: false, type: :uuid, foreign_key: true, index: false
      t.uuid :event_id, null: false
      t.jsonb :command, null: false
      t.jsonb :result, null: false
      t.datetime :created_at, null: false
      t.index [:user_id, :event_id], unique: true
    end
  end
end
