import type { GithubRepository } from '@medusa/infra-common/rootGithubPool';
import { pulumiStateBucket } from '@medusa/infra-common/utils/pulumiStateBucket';
import * as gcp from '@pulumi/gcp';
import * as pulumi from '@pulumi/pulumi';
import * as random from '@pulumi/random';
import { primaryLocation, rootGithubPool } from '../../organization.ts';
import {
  type Solution,
  solutionBaselineServices,
  solutionFolder,
  solutionProject,
} from '../convention.ts';

/**
 * Codefarm's third generation, apart from the second: its own folder, projects, namespace and
 * hostname, sharing nothing with it.
 */
export const codefarmGen3: Solution = { id: 'codefarm-gen3', name: 'Codefarm gen3' };

/** The repository of gen3's infrastructure: its base stack. */
export const codefarmGen3InfraRepository: GithubRepository = {
  name: 'codefarm-gen3-infra',
  id: '1518276315',
};

export const codefarmGen3Folder = solutionFolder(codefarmGen3);

/** The base stack's project, for what the environments share, like images; `x` for "cross-environment". */
export const codefarmGen3Base = solutionProject(codefarmGen3, codefarmGen3Folder, 'x', 'base');

export const codefarmGen3BaseProject = codefarmGen3Base.project;

const { provider } = codefarmGen3Base;

const baseServices = solutionBaselineServices('codefarm-gen3-x', codefarmGen3Base);

/** Applies the base stack. */
export const codefarmGen3BaseProvisioner = new gcp.serviceaccount.Account(
  'codefarm-gen3-base-provisioner',
  {
    project: codefarmGen3BaseProject.projectId,
    accountId: 'base-provisioner',
    displayName: 'Base provisioner',
  },
  { provider, dependsOn: baseServices },
);

/** Previews gen3's stacks from pull requests; never writes. */
export const codefarmGen3Reader = new gcp.serviceaccount.Account(
  'codefarm-gen3-reader',
  { project: codefarmGen3BaseProject.projectId, accountId: 'reader', displayName: 'Reader' },
  { provider, dependsOn: baseServices },
);

new gcp.projects.IAMMember(
  'codefarm-gen3-base-provisioner-owner',
  {
    project: codefarmGen3BaseProject.projectId,
    role: 'roles/owner',
    member: pulumi.interpolate`serviceAccount:${codefarmGen3BaseProvisioner.email}`,
  },
  { provider },
);

new gcp.projects.IAMMember(
  'codefarm-gen3-reader-base-viewer',
  {
    project: codefarmGen3BaseProject.projectId,
    role: 'roles/viewer',
    member: pulumi.interpolate`serviceAccount:${codefarmGen3Reader.email}`,
  },
  { provider },
);

// Lets the reader preview the IAM that gen3's stacks manage, which viewers can't see
new gcp.projects.IAMMember(
  'codefarm-gen3-reader-base-security-reviewer',
  {
    project: codefarmGen3BaseProject.projectId,
    role: 'roles/iam.securityReviewer',
    member: pulumi.interpolate`serviceAccount:${codefarmGen3Reader.email}`,
  },
  { provider },
);

rootGithubPool.allowRunsOnBranch(
  'codefarm-gen3-base-provisioner-github',
  codefarmGen3BaseProvisioner,
  codefarmGen3InfraRepository,
  'main',
  { provider },
);

rootGithubPool.allowRunsOnPullRequests(
  'codefarm-gen3-reader-github',
  codefarmGen3Reader,
  codefarmGen3InfraRepository,
  { provider },
);

/** The random suffix of the base state bucket name. */
const codefarmGen3BaseStateBucketSuffix = new random.RandomId(
  'codefarm-gen3-base-state-bucket-suffix',
  { byteLength: 4 },
);

export const codefarmGen3BaseStateBucket = pulumiStateBucket(
  'codefarm-gen3-base-state',
  codefarmGen3BaseProject.projectId,
  pulumi.interpolate`codefarm-gen3-base-state-${codefarmGen3BaseStateBucketSuffix.hex}`,
  primaryLocation,
  { provider, dependsOn: baseServices },
);

new gcp.storage.BucketIAMMember(
  'codefarm-gen3-reader-base-state',
  {
    bucket: codefarmGen3BaseStateBucket.name,
    role: 'roles/storage.objectViewer',
    member: pulumi.interpolate`serviceAccount:${codefarmGen3Reader.email}`,
  },
  { provider },
);
