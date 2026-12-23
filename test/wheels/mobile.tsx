// A plugin's module for phones, as people write it; built by tasselloMobile()
// (TestRobots.build)

import { Text } from 'react-native';
import {
  definePlugin,
  defineWidget,
  defineStatusWidget,
  NodesIcon,
  StatusReadout,
  useTopic,
  type WidgetProps,
} from 'tassello/native';

const base = { description: '', icon: NodesIcon, defaultSize: { w: 3, h: 2 }, minSize: { w: 2, h: 1 } };

function Gauge({ config }: WidgetProps<{ topic: string }>) {
  const { status } = useTopic(config.topic, 5);
  return <Text>{`Gauge of ${config.topic}: ${status}`}</Text>;
}

function Broken(): never {
  throw new Error('no wheels');
}

export default definePlugin({
  widgets: [
    defineWidget<{ topic: string }>({
      ...base,
      type: 'wheels.gauge',
      name: 'Gauge',
      component: Gauge,
      properties: [{ key: 'topic', label: 'Topic', kind: 'topic', default: '', topicTypes: [] }],
    }),
    defineWidget({ ...base, type: 'wheels.broken', name: 'Broken', component: Broken, properties: [] }),
  ],
  statusWidgets: [
    defineStatusWidget({
      ...{ type: 'wheels.count', name: 'Wheels', description: '', icon: NodesIcon, defaultWidth: 4, minWidth: 1, properties: [] },
      component: () => <StatusReadout icon={<NodesIcon />} value="4" title="Four wheels" />,
    }),
  ],
  defaults: { 'wheels.gauge': { topic: '/wheels' }, speedometer: { maxSpeed: 0.8 } },
});
