class TaskCommandReceipt < ApplicationRecord
  self.filter_attributes += %i[command result]

  belongs_to :user
end
