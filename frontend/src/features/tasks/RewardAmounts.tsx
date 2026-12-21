import { rewardAmounts, type TaskRewardReceipt } from "./attributes";
import { TaskIcon } from "./TaskIcon";

export function RewardAmounts({ reward }: { reward: TaskRewardReceipt }) {
  return rewardAmounts(reward).map(({ icon, label }) =>
    <span className="task-reward-amount" key={`${icon}-${label}`}><TaskIcon name={icon} />{label}</span>
  );
}
