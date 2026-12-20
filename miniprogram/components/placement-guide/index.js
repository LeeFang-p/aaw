Component({
  properties: {
    charging: Boolean,
    phase: { type: String, value: 'fit' },
    muscle: String,
    note: String,
  },
  data: {
    steps: {
      fit: { title: '固定传感器', hint: '让三个金色触点贴合皮肤，用绑带固定后松手。' },
      rest: { title: '保持静息', hint: '放松目标肌群，保持不动，等待信号稳定。' },
      contract: { title: '轻柔发力', hint: '按平常的节奏轻轻收缩目标肌群，无需用力挤压。' },
      release: { title: '缓慢放松', hint: '停止发力，让肌肉放松，等待下一条提示。' },
      done: { title: '检查通过', hint: '保持当前佩戴位置和绑带松紧度。' },
    },
  },
});
