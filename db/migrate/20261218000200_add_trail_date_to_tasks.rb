class AddTrailDateToTasks < ActiveRecord::Migration[8.1]
  def change
    add_column :tasks, :trail_date, :date
  end
end
