import test from 'node:test';
import assert from 'node:assert/strict';
import {compactNodeLabel} from '../src/markdown/flowchart-position.js';

test('流程图节点位置和连线保留短名称，超过十个字符时只显示首两字和末字', () => {
  assert.equal(compactNodeLabel('设备必须在检查设备类型绑定台账中配置多个不同模块的台账'), '设备...账');
  assert.equal(compactNodeLabel('发送到MQ'), '发送到MQ');
  assert.equal(compactNodeLabel('一二三四五六七八九十'), '一二三四五六七八九十');
  assert.equal(compactNodeLabel('将查询到的数据与设备信息\n拼接'), '将查...接');
  assert.equal(compactNodeLabel('👩‍💻二三四五六七八九十📦'), '👩‍💻二...📦');
});
