import test from 'node:test';
import assert from 'node:assert/strict';
import {positionNodeLabel} from '../src/markdown/flowchart-position.js';

test('节点位置保留短名称，超过十个字符时只显示首两字和末字', () => {
  assert.equal(positionNodeLabel('发送到MQ'), '发送到MQ');
  assert.equal(positionNodeLabel('一二三四五六七八九十'), '一二三四五六七八九十');
  assert.equal(positionNodeLabel('将查询到的数据与设备信息\n拼接'), '将查...接');
  assert.equal(positionNodeLabel('👩‍💻二三四五六七八九十📦'), '👩‍💻二...📦');
});
