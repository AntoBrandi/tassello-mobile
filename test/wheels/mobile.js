// A plugin's module for phones, as its build makes it

const { jsx } = require('react/jsx-runtime');
const { Text } = require('react-native');
const { definePlugin, defineWidget, defineStatusWidget, NodesIcon, StatusReadout, useTopic } = require('tassello/native');

const base = { description: '', icon: NodesIcon, defaultSize: { w: 3, h: 2 }, minSize: { w: 2, h: 1 } };
const topic = { key: 'topic', label: 'Topic', kind: 'topic', default: '', topicTypes: [] };

function Gauge({ config }) {
  const { status } = useTopic(config.topic, 5);
  return jsx(Text, { children: `Gauge of ${config.topic}: ${status}` });
}

function Broken() {
  throw new Error('no wheels');
}

exports.default = definePlugin({
  widgets: [
    defineWidget({ ...base, type: 'wheels.gauge', name: 'Gauge', component: Gauge, properties: [topic] }),
    defineWidget({ ...base, type: 'wheels.broken', name: 'Broken', component: Broken, properties: [] }),
  ],
  statusWidgets: [
    defineStatusWidget({
      ...{ type: 'wheels.count', name: 'Wheels', description: '', icon: NodesIcon, defaultWidth: 4, minWidth: 1, properties: [] },
      component: () => jsx(StatusReadout, { value: '4', title: 'Four wheels' }),
    }),
  ],
  defaults: { 'wheels.gauge': { topic: '/wheels' }, speedometer: { maxSpeed: 0.8 } },
});
