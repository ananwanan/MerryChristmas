import { Box3, CubicBezierCurve3, MathUtils, Vector3 } from 'three';
import { CrownProfile, crownBase } from './CrownProfile';
import { SeededRandom } from './SeededRandom';
import { branchFrame, frameAt, radiusAt, TreeSkeleton, type BranchLevel, type TreeBranch } from './TreeSkeleton';
import type { TreeConfig } from './TreeConfig';

const tau = Math.PI * 2;
const goldenAngle = Math.PI * (3 - Math.sqrt(5));
export const treeAlgorithmVersion = 1;

interface BranchSpec {
  id: number;
  parent: TreeBranch | null;
  parentT: number;
  level: BranchLevel;
  whorl: number;
  curve: CubicBezierCurve3;
  radius: number;
  tipRadius: number;
  azimuth: number;
  curvature: number;
}

function makeBranch(spec: BranchSpec): TreeBranch {
  const { id, parent, parentT, level, whorl, curve, radius, tipRadius, azimuth, curvature } = spec;
  const direction = new Vector3().subVectors(curve.v3, curve.v0);
  // A cubic stays inside its control-point hull. Allow for the irregular wood cross-section.
  const bounds = new Box3().setFromPoints([curve.v0, curve.v1, curve.v2, curve.v3]).expandByScalar(radius * 1.42);
  return {
    id, parentId: parent?.id ?? null, primaryId: level < 2 ? id : parent!.primaryId,
    parentT, level, whorl, curve, radius, tipRadius, bounds, azimuth, curvature,
    length: curve.getLengths(8)[8], elevation: Math.atan2(direction.y, Math.hypot(direction.x, direction.z)),
  };
}

export function generateSkeleton(config: Readonly<TreeConfig>) {
  const random = new SeededRandom(config.seed);
  const trunkRandom = random.fork(1);
  const lean = trunkRandom.range(0.033, 0.11) * config.height / 4.5;
  const phase = trunkRandom.range(0, tau);
  const trunk = makeBranch({
    id: 0, parent: null, parentT: 0, level: 0, whorl: -1, azimuth: 0, curvature: lean,
    radius: config.trunkRadius, tipRadius: 0.00085,
    curve: new CubicBezierCurve3(
      new Vector3(),
      new Vector3(Math.cos(phase) * lean * 1.5, config.height * 0.31, Math.sin(phase) * lean * 1.3),
      new Vector3(-Math.cos(phase) * lean * 1.7, config.height * 0.70, -Math.sin(phase) * lean),
      new Vector3(Math.sin(phase) * lean, config.height, Math.cos(phase) * lean * 0.7),
    ),
  });
  const crown = new CrownProfile(config, phase);
  const branches: TreeBranch[] = [trunk];
  const local = branchFrame();
  const tiers = config.primaryBranchDensity;

  function lateral(parent: TreeBranch, count: number, level: 2 | 3, branchSeed: SeededRandom) {
    for (let index = 0; index < count; index++) {
      const rng = branchSeed.fork(index + 30);
      const slot = (index + rng.range(0.18, 0.82)) / count;
      const t = MathUtils.lerp(level === 2 ? 0.15 : 0.18, 0.985, slot);
      frameAt(parent, t, local);
      const side = index % 2 === 0 ? 1 : -1;
      const spread = Math.min(1.48, (level === 2 ? rng.range(0.66, 1.22) : rng.range(0.58, 1.40)) *
        (1 + config.branchAngleVariation * rng.centered()));
      const basalPitch = level === 2 ? rng.range(-0.32, 0.47) : rng.range(-0.27, 0.52);
      const uprightShoot = index % 5 === 2 ? rng.range(0.24, 0.68) : 0;
      const direction = local.tangent.clone().multiplyScalar(Math.cos(spread))
        .addScaledVector(local.side, side * Math.sin(spread))
        .addScaledVector(local.up, basalPitch + uprightShoot).normalize();
      const length = Math.max(0.012, parent.length * (level === 2 ? 0.58 : 0.66) *
        (1 - 0.78 * Math.pow(t, 1.7)) * rng.range(0.72, 1.3));
      const start = parent.curve.getPoint(t);
      const arch = length * rng.range(0.03, 0.21) * (0.65 + config.branchCurvature);
      const droop = length * config.branchDroop * rng.range(-0.20, 0.23);
      const end = start.clone().addScaledVector(direction, length);
      end.y -= droop;
      const curve = new CubicBezierCurve3(start,
        start.clone().addScaledVector(direction, length * 0.32).addScaledVector(local.up, arch),
        start.clone().addScaledVector(direction, length * 0.71).addScaledVector(local.side, side * arch * 0.26)
          .addScaledVector(local.up, -arch * 0.53),
        end,
      );
      const radius = radiusAt(parent, t) * (level === 2 ? rng.range(0.32, 0.59) : rng.range(0.32, 0.66));
      const id = parent.id + (index + 1) * (level === 2 ? 16 : 1);
      const child = makeBranch({
        id, parent, parentT: t, level, whorl: parent.whorl, curve, radius,
        tipRadius: radius * 0.20, azimuth: Math.atan2(direction.z, direction.x), curvature: arch,
      });
      branches.push(child);
      if (level === 2 && config.branchLevels === 3) {
        const twigs = Math.max(2, Math.round(config.tertiaryBranchDensity * MathUtils.clamp(length / 0.28, 0.35, 1) + rng.centered()));
        lateral(child, twigs, 3, rng.fork(92));
      }
    }
  }

  for (let whorl = 0; whorl < tiers; whorl++) {
    const tier = random.fork(100 + whorl);
    const fraction = whorl / (tiers - 1);
    const nominal = MathUtils.lerp(crownBase + 0.027, 0.972, Math.pow(fraction, 0.94));
    const tierPhase = phase + goldenAngle * whorl + tier.range(-0.5, 0.5);
    const count = Math.min(8, Math.max(4, Math.round(MathUtils.lerp(6.7, 5.1, fraction) + tier.centered() * 2.5)));
    for (let slot = 0; slot < count; slot++) {
      const id = (1 + whorl * 8 + slot) * 512;
      const rng = tier.fork(slot + 8);
      const t = MathUtils.clamp(nominal + rng.range(-0.026, 0.026) * (1.12 - fraction * 0.48), 0.11, 0.978);
      const start = trunk.curve.getPoint(t);
      const theta = tierPhase + slot * tau / count + config.branchAngleVariation * rng.range(-1.14, 1.14);
      const length = Math.max(0.059, crown.radius(start.y, theta) * 0.89 *
        rng.range(1 - config.branchLengthVariation, 1 + config.branchLengthVariation * 0.65));
      const x = Math.cos(theta), z = Math.sin(theta);
      const sweep = config.branchCurvature * rng.range(-1, 1) * length * 0.57;
      const tipLift = length * (0.17 + 0.28 * fraction + rng.range(-0.10, 0.24));
      const drop = config.branchDroop * (1.04 - fraction * 0.76) * length * rng.range(0.47, 1.05);
      const curve = new CubicBezierCurve3(start,
        start.clone().add(new Vector3(x * length * 0.28, tipLift * 0.40, z * length * 0.28)),
        start.clone().add(new Vector3(x * length * 0.71 - z * sweep, -drop * 1.36, z * length * 0.71 + x * sweep)),
        start.clone().add(new Vector3(x * length - z * sweep * 0.29, tipLift - drop, z * length + x * sweep * 0.29)),
      );
      const radius = Math.min(radiusAt(trunk, t, config.trunkTaper) * rng.range(0.23, 0.43), 0.036 * (length / 1.3));
      const primary = makeBranch({
        id, parent: trunk, parentT: t, level: 1, whorl, curve, radius,
        tipRadius: radius * 0.095, azimuth: theta, curvature: sweep,
      });
      branches.push(primary);
      if (config.branchLevels >= 2) {
        const laterals = Math.max(2, Math.round(config.secondaryBranchDensity * (0.49 + 0.51 * Math.min(1, length / 0.82)) + rng.centered() * 2));
        lateral(primary, laterals, 2, rng.fork(72));
      }
    }
  }
  return new TreeSkeleton(branches);
}
