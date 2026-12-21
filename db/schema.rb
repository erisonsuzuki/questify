# This file is auto-generated from the current state of the database. Instead
# of editing this file, please use the migrations feature of Active Record to
# incrementally modify your database, and then regenerate this schema definition.
#
# This file is the source Rails uses to define your schema when running `bin/rails
# db:schema:load`. When creating a new database, `bin/rails db:schema:load` tends to
# be faster and is potentially less error prone than running all of your
# migrations from scratch. Old migrations may fail to apply correctly if those
# migrations use external dependencies or application code.
#
# It's strongly recommended that you check this file into your version control system.

ActiveRecord::Schema[8.1].define(version: 2026_12_21_000200) do
  # These are extensions that must be enabled in order to support this database
  enable_extension "pg_catalog.plpgsql"

  create_table "access_sessions", id: :uuid, default: -> { "gen_random_uuid()" }, force: :cascade do |t|
    t.uuid "user_id", null: false
    t.datetime "last_seen_at", null: false
    t.datetime "absolute_expires_at", null: false
    t.datetime "authenticated_at"
    t.datetime "revoked_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["user_id"], name: "index_access_sessions_on_user_id"
  end

  create_table "accounts", id: :uuid, default: -> { "gen_random_uuid()" }, force: :cascade do |t|
    t.uuid "user_id", null: false
    t.string "email", null: false
    t.string "password_digest", null: false
    t.datetime "verified_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["email"], name: "index_accounts_on_email", unique: true
    t.index ["user_id"], name: "index_accounts_on_user_id", unique: true
  end

  create_table "credential_tokens", id: :uuid, default: -> { "gen_random_uuid()" }, force: :cascade do |t|
    t.uuid "account_id", null: false
    t.string "purpose", null: false
    t.string "digest", null: false
    t.text "delivery_payload"
    t.datetime "expires_at", null: false
    t.datetime "consumed_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["account_id"], name: "index_credential_tokens_on_account_id"
    t.index ["digest"], name: "index_credential_tokens_on_digest", unique: true
    t.check_constraint "purpose::text = ANY (ARRAY['verify'::character varying::text, 'reset'::character varying::text])", name: "credential_tokens_purpose"
  end

  create_table "login_buckets", id: :uuid, default: -> { "gen_random_uuid()" }, force: :cascade do |t|
    t.string "key", null: false
    t.jsonb "failures", default: [], null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["key"], name: "index_login_buckets_on_key", unique: true
  end

  create_table "registrations", id: :uuid, default: -> { "gen_random_uuid()" }, force: :cascade do |t|
    t.uuid "account_id", null: false
    t.uuid "source_user_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["account_id"], name: "index_registrations_on_account_id", unique: true
    t.index ["source_user_id"], name: "index_registrations_on_source_user_id"
  end

  create_table "task_command_receipts", id: :uuid, default: -> { "gen_random_uuid()" }, force: :cascade do |t|
    t.uuid "user_id", null: false
    t.uuid "event_id", null: false
    t.jsonb "command", null: false
    t.jsonb "result", null: false
    t.datetime "created_at", null: false
    t.index ["user_id", "event_id"], name: "index_task_command_receipts_on_user_id_and_event_id", unique: true
  end

  create_table "task_rewards", id: :uuid, default: -> { "gen_random_uuid()" }, force: :cascade do |t|
    t.uuid "user_id", null: false
    t.uuid "task_id", null: false
    t.string "task_title", null: false
    t.string "category", null: false
    t.string "rule_version", null: false
    t.integer "xp", null: false
    t.integer "leaves", null: false
    t.integer "play_credit", null: false
    t.string "care_need"
    t.integer "care_points", default: 0, null: false
    t.jsonb "items", default: [], null: false
    t.datetime "awarded_at", null: false
    t.index ["user_id", "awarded_at", "id"], name: "index_task_rewards_on_user_id_and_awarded_at_and_id"
    t.index ["user_id", "task_id"], name: "index_task_rewards_on_user_id_and_task_id", unique: true
    t.check_constraint "xp >= 0 AND leaves >= 0 AND play_credit >= 0 AND care_points >= 0 AND care_points <= 100", name: "task_rewards_nonnegative_grants"
  end

  create_table "tasks", id: :uuid, default: -> { "gen_random_uuid()" }, force: :cascade do |t|
    t.uuid "user_id", null: false
    t.string "title", null: false
    t.text "description", default: "", null: false
    t.string "category", default: "other", null: false
    t.datetime "due_at"
    t.string "time_zone", null: false
    t.integer "estimate_minutes"
    t.string "priority"
    t.string "status", default: "pending", null: false
    t.integer "lock_version", default: 0, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.datetime "archived_at"
    t.date "trail_date"
    t.jsonb "subtasks", default: [], null: false
    t.integer "subtasks_revision", default: 0, null: false
    t.index ["user_id", "created_at", "id"], name: "index_tasks_on_user_id_and_created_at_and_id"
    t.index ["user_id"], name: "index_tasks_on_user_id"
    t.check_constraint "category::text = ANY (ARRAY['casa'::character varying, 'autocuidado'::character varying, 'rotina'::character varying, 'estudo'::character varying, 'trabalho'::character varying, 'exercicio'::character varying, 'projetos'::character varying, 'other'::character varying]::text[])", name: "tasks_category"
    t.check_constraint "char_length(btrim(title::text)) >= 1 AND char_length(btrim(title::text)) <= 120", name: "tasks_title_length"
    t.check_constraint "char_length(description) <= 10000", name: "tasks_description_length"
    t.check_constraint "estimate_minutes IS NULL OR estimate_minutes > 0", name: "tasks_estimate"
    t.check_constraint "lock_version >= 0", name: "tasks_version"
    t.check_constraint "priority IS NULL OR (priority::text = ANY (ARRAY['baixa'::character varying, 'media'::character varying, 'alta'::character varying]::text[]))", name: "tasks_priority"
    t.check_constraint "status::text = ANY (ARRAY['pending'::character varying, 'completed'::character varying]::text[])", name: "tasks_status"
    t.check_constraint "subtasks_revision >= 0", name: "tasks_subtasks_revision"
  end

  create_table "users", id: :uuid, default: -> { "gen_random_uuid()" }, force: :cascade do |t|
    t.string "kind", null: false
    t.datetime "last_online_at", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.check_constraint "kind::text = ANY (ARRAY['guest'::character varying::text, 'account'::character varying::text])", name: "users_kind"
  end

  add_foreign_key "access_sessions", "users"
  add_foreign_key "accounts", "users"
  add_foreign_key "credential_tokens", "accounts"
  add_foreign_key "registrations", "accounts"
  add_foreign_key "registrations", "users", column: "source_user_id"
  add_foreign_key "task_command_receipts", "users"
  add_foreign_key "task_rewards", "users"
  add_foreign_key "tasks", "users"
end
