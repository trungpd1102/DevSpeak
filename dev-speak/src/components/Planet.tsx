import { View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { PLANET } from '../lib/palette';

/** Ring as an ellipse tilted -12°: the back half goes over the top, the front half under. */
const RING_BACK = 'M15 69.6 A46 16 -12 0 1 105 50.4';
const RING_FRONT = 'M15 69.6 A46 16 -12 0 0 105 50.4';

/** DevSpeak's own character, drawn for this project. Decoration only. */
export function Planet({ size = 96 }: { size?: number }) {
  return (
    <View aria-hidden importantForAccessibility="no-hide-descendants">
      <Svg width={size} height={size} viewBox="0 0 120 120">
        <Path d={RING_BACK} stroke={PLANET.ringShade} strokeWidth={8} strokeLinecap="round" fill="none" />
        <Circle cx={60} cy={63} r={34} fill={PLANET.shade} />
        <Circle cx={60} cy={60} r={34} fill={PLANET.body} />
        <Circle cx={47} cy={46} r={9} fill={PLANET.glow} opacity={0.7} />
        <Circle cx={72} cy={72} r={5} fill={PLANET.shade} opacity={0.6} />
        <Circle cx={52} cy={78} r={3} fill={PLANET.shade} opacity={0.6} />
        <Path d={RING_FRONT} stroke={PLANET.ring} strokeWidth={8} strokeLinecap="round" fill="none" />
      </Svg>
    </View>
  );
}
