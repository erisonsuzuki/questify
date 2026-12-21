module TaskAccess
  extend ActiveSupport::Concern

  included do
    before_action :require_task_user!
  end

  private

  def require_task_user!
    return false unless require_user!
    return true if current_user.kind == "guest"
    require_verified_account!
  end
end
