module V1
  class TasksController < ApplicationController
    include TaskAccess
    rescue_from Tasks::Attributes::InvalidInput do |error|
      task_error(error.field)
    end
    rescue_from Tasks::Change::Conflict do
      api_error("task_conflict", "A tarefa mudou ou foi arquivada. Recarregue para continuar.", :conflict)
    end
    rescue_from ActiveRecord::RecordInvalid do |error|
      task_error(error.record.errors.attribute_names.first.to_s)
    end

    def index
      tasks = current_user.tasks.order(:created_at, :id)
      if params.key?(:user_id)
        raise ActiveRecord::RecordNotFound unless params[:user_id] == current_user.id
        render json: { user_id: current_user.id, tasks: tasks.with_reward_snapshot.map(&:as_sync_json) }
      else
        render json: { tasks: tasks.map(&:as_task_json) }
      end
    end

    def rewards
      rewards = current_user.task_rewards.order(awarded_at: :desc, id: :desc).to_a
      total_xp = rewards.sum(&:xp)
      render json: { rewards: rewards.map(&:as_receipt), total_xp: total_xp,
                     level: Tasks::RewardRules.level_for(total_xp) }
    end

    def show
      render json: { task: current_user.tasks.find(params[:id]).as_task_json }
    end

    def create
      task = Tasks::Create.call(user: current_user, attributes: task_attributes)
      render json: { task: task.as_task_json }, status: :created
    end

    def update
      render json: { task: change_task(:edit, task_attributes).as_task_json }
    end

    def archive
      render json: { task: change_task(:archive).as_task_json }
    end

    def restore
      render json: { task: change_task(:restore).as_task_json }
    end

    def destroy
      change_task(:delete)
      head :no_content
    end

    private

    def task_attributes
      params.slice(*Tasks::Attributes::FIELDS).each_pair.to_h
    end

    def change_task(action, attributes = {})
      Tasks::Change.call(user: current_user, id: params[:id], expected_version: params[:expected_version],
                         action: action, attributes: attributes)
    end

    def task_error(field)
      messages = {
        "title" => "Informe um título de 1 a 120 caracteres.",
        "description" => "Use até 10.000 caracteres na descrição.",
        "category" => "Escolha uma categoria válida.",
        "due_at" => "Confira a data e o horário.",
        "trail_date" => "Confira o dia da trilha.",
        "time_zone" => "Informe um fuso horário válido.",
        "estimate_minutes" => "Informe uma estimativa inteira e positiva em minutos.",
        "priority" => "Escolha uma prioridade válida.",
        "expected_version" => "Informe a versão da tarefa."
      }
      api_error("invalid_task_#{messages.key?(field) ? field : 'input'}",
                messages.fetch(field, "Confira os dados informados."), :unprocessable_entity)
    end
  end
end
