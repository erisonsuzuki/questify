module V1
  class TasksController < ApplicationController
    before_action :require_task_user!
    rescue_from Tasks::Create::InvalidInput do |error|
      task_error(error.field)
    end
    rescue_from ActiveRecord::RecordInvalid do |error|
      task_error(error.record.errors.attribute_names.first.to_s)
    end

    def index
      render json: { tasks: current_user.tasks.order(:created_at, :id).map(&:as_task_json) }
    end

    def show
      render json: { task: current_user.tasks.find(params[:id]).as_task_json }
    end

    def create
      task = Tasks::Create.call(user: current_user, attributes: params.permit(
        :title, :description, :category, :due_at, :time_zone, :estimate_minutes, :priority
      ).to_h)
      render json: { task: task.as_task_json }, status: :created
    end

    private

    def require_task_user!
      return false unless require_user!
      return true if current_user.kind == "guest"
      require_verified_account!
    end

    def task_error(field)
      messages = {
        "title" => "Informe um título de 1 a 120 caracteres.",
        "description" => "Use até 10.000 caracteres na descrição.",
        "category" => "Escolha uma categoria válida.",
        "due_at" => "Confira a data e o horário.",
        "time_zone" => "Informe um fuso horário válido.",
        "estimate_minutes" => "Informe uma estimativa inteira e positiva em minutos.",
        "priority" => "Escolha uma prioridade válida."
      }
      api_error("invalid_task_#{messages.key?(field) ? field : 'input'}",
                messages.fetch(field, "Confira os dados informados."), :unprocessable_entity)
    end
  end
end
