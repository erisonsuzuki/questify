module V1
  class TaskSyncController < ApplicationController
    include TaskAccess

    EVENT_LIMIT = 100
    BODY_LIMIT = 1.megabyte

    rescue_from JSON::ParserError do
      invalid_batch
    end

    def create
      return batch_too_large if request.content_length.to_i > BODY_LIMIT || request.raw_post.bytesize > BODY_LIMIT

      batch = JSON.parse(request.raw_post)
      unless batch.is_a?(Hash) && batch.keys.sort == %w[events user_id] && batch["events"].is_a?(Array) &&
             !batch["events"].empty? && batch["user_id"].is_a?(String)
        return invalid_batch
      end
      raise ActiveRecord::RecordNotFound unless batch.fetch("user_id") == current_user.id

      events = batch.fetch("events")
      return batch_too_large if events.size > EVENT_LIMIT

      render json: { results: Tasks::SyncBatch.call(user: current_user, events: events) }
    end

    private

    def invalid_batch
      api_error("invalid_sync_batch", "Confira os dados da sincronização.", :unprocessable_entity)
    end

    def batch_too_large
      api_error("sync_batch_too_large", "O lote é grande demais para enviar.", :content_too_large)
    end
  end
end
