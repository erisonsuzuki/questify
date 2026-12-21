require "test_helper"

class TaskRewardRulesTest < ActiveSupport::TestCase
  test "published_rules_and_progression_match" do
    expected = { 99 => 1, 100 => 2, 299 => 2, 300 => 3, 600 => 4 }
    expected.each { |xp, level| assert_equal level, Tasks::RewardRules.level_for(xp), "level for #{xp} XP" }
  end

  test "approved grants are deterministic and cap care without suppressing items" do
    user = User.create!(kind: "guest", last_online_at: Time.current)
    expected = {
      "casa" => ["food", ["bambu"]],
      "autocuidado" => ["hygiene", []],
      "rotina" => ["sleep", []],
      "estudo" => ["fun", []],
      "trabalho" => ["fun", ["teclado-mini"]],
      "exercicio" => ["fun", []],
      "projetos" => [nil, ["mapa"]],
      "other" => [nil, []]
    }
    expected.each do |category, (need, items)|
      task = user.tasks.build(title: "Tarefa", category: category, time_zone: "UTC")
      grant = Tasks::RewardRules.grant_attributes(task, user.task_rewards)
      assert_equal [10, 5, 1], grant.values_at("xp", "leaves", "play_credit")
      assert_equal [need, need ? 10 : 0], grant.values_at("care_need", "care_points")
      assert_equal items, grant.fetch("items").pluck("id")
    end

    11.times do
      task = user.tasks.create!(title: "Limpar a mesa", category: "casa", time_zone: "UTC")
      Tasks::Completion.call(user: user, id: task.id, expected_version: 0, checklist_revision: 0,
                             allow_open_steps: false, action: :complete)
    end
    assert_equal 100, user.task_rewards.sum(:care_points)
    exhausted = user.task_rewards.find_by!(care_points: 0)
    assert_equal({ "need" => "food", "points" => 10 }, exhausted.items.sole.fetch("effect"))
  end
end
