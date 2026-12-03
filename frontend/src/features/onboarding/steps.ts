export const tutorialSteps = [
  { target: 'home-add-task', scope: 'page', title: '先添加一个任务', description: '点「下一步」，打开任务表单看看。这里只打开表单，不会自动创建任务。', interactive: true },
  { target: 'task-goal', scope: 'task', title: '目标可以慢慢来', description: '这里能选择目标，也可以保留「不关联目标」直接记待办。关联目标后才会显示评分方案。', interactive: false },
  { target: 'home-goals', scope: 'page', title: '目标就在首页', description: '在这里新建目标，或点目标筛选下方任务。小数字表示当前日期清单的完成情况。', interactive: false },
  { target: 'home-boss', scope: 'page', title: '每次行动都有进展', description: '目标任务完成一次，Boss 就扣 1 HP。普通待办也算连续行动，点卡片可查看冒险。', interactive: false },
  { target: 'header-rewards', scope: 'page', title: '给自己一点奖励', description: '完成目标任务可以积累积分。点这里，去看看给自己准备的奖励。', interactive: false },
  { target: 'reward-add', scope: 'page', title: '努力之后，也记得休息', description: '给自己准备一份期待的小奖励吧，例如看一部电影、吃喜欢的甜点，或安心休息一会儿。以后想重看教学，点右上角的 ? 就好。', interactive: false },
] as const;
