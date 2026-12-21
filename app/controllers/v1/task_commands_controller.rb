module V1
  class TaskCommandsController < ApplicationController
    include TaskAccess

    rescue_from JSON::ParserError, Tasks::Attributes::InvalidInput do
      api_error("invalid_task_command", "Confira os dados da tarefa.", :unprocessable_entity)
    end

    rescue_from Tasks::Change::Conflict, ActiveRecord::RecordNotUnique do
      api_error("task_conflict", "A tarefa mudou. A alteração foi preservada neste dispositivo.", :conflict)
    end

    def create
      if request.content_length.to_i > 1.megabyte || request.raw_post.bytesize > 1.megabyte
        return api_error("task_command_too_large", "A alteração é grande demais para enviar.", :content_too_large)
      end

      command = JSON.parse(request.raw_post)
      render json: Tasks::ApplyCommand.call(user: current_user, id: params[:id], command: command)
    end
  end
end
