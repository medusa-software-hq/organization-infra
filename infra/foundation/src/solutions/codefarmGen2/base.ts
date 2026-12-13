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
 * Codefarm's second generation, apart from the first: its own folder, projects, namespace and
 * hostname, sharing nothing with it.
 */
export const codefarmGen2: Solution = { id: 'codefarm-gen2', name: 'Codefarm gen2' };

/** The repository of gen2's infrastructure: its base stack. */
export const codefarmGen2InfraRepository: GithubRepository = {
  name: 'codefarm-gen2-infra',
  id: '1494981114',
};

export const codefarmGen2Folder = solutionFolder(codefarmGen2);

/** The base stack's project, for what the environments share, like images; `x` for "cross-environment". */
export const codefarmGen2Base = solutionProject(codefarmGen2, codefarmGen2Folder, 'x', 'base');

export const codefarmGen2BaseProject = codefarmGen2Base.project;

const { provider } = codefarmGen2Base;

const baseServices = solutionBaselineServices('codefarm-gen2-x', codefarmGen2Base);

/** Applies the base stack. */
export const codefarmGen2BaseProvisioner = new gcp.serviceaccount.Account(
  'codefarm-gen2-base-provisioner',
  {
    project: codefarmGen2BaseProject.projectId,
    accountId: 'base-provisioner',
    displayName: 'Base provisioner',
  },
  { provider, dependsOn: baseServices },
);

/** Previews gen2's stacks from pull requests; never writes. */
export const codefarmGen2Reader = new gcp.serviceaccount.Account(
  'codefarm-gen2-reader',
  { project: codefarmGen2BaseProject.projectId, accountId: 'reader', displayName: 'Reader' },
  { provider, dependsOn: baseServices },
);

new gcp.projects.IAMMember(
  'codefarm-gen2-base-provisioner-owner',
  {
    project: codefarmGen2BaseProject.projectId,
    role: 'roles/owner',
    member: pulumi.interpolate`serviceAccount:${codefarmGen2BaseProvisioner.email}`,
  },
  { provider },
);

new gcp.projects.IAMMember(
  'codefarm-gen2-reader-base-viewer',
  {
    project: codefarmGen2BaseProject.projectId,
    role: 'roles/viewer',
    member: pulumi.interpolate`serviceAccount:${codefarmGen2Reader.email}`,
  },
  { provider },
);

// Lets the reader preview the IAM that gen2's stacks manage, which viewers can't see
new gcp.projects.IAMMember(
  'codefarm-gen2-reader-base-security-reviewer',
  {
    project: codefarmGen2BaseProject.projectId,
    role: 'roles/iam.securityReviewer',
    member: pulumi.interpolate`serviceAccount:${codefarmGen2Reader.email}`,
  },
  { provider },
);

rootGithubPool.allowRunsOnBranch(
  'codefarm-gen2-base-provisioner-github',
  codefarmGen2BaseProvisioner,
  codefarmGen2InfraRepository,
  'main',
  { provider },
);

rootGithubPool.allowRunsOnPullRequests(
  'codefarm-gen2-reader-github',
  codefarmGen2Reader,
  codefarmGen2InfraRepository,
  { provider },
);

/** The random suffix of the base state bucket name. */
const codefarmGen2BaseStateBucketSuffix = new random.RandomId(
  'codefarm-gen2-base-state-bucket-suffix',
  { byteLength: 4 },
);

export const codefarmGen2BaseStateBucket = pulumiStateBucket(
  'codefarm-gen2-base-state',
  codefarmGen2BaseProject.projectId,
  pulumi.interpolate`codefarm-gen2-base-state-${codefarmGen2BaseStateBucketSuffix.hex}`,
  primaryLocation,
  { provider, dependsOn: baseServices },
);

new gcp.storage.BucketIAMMember(
  'codefarm-gen2-reader-base-state',
  {
    bucket: codefarmGen2BaseStateBucket.name,
    role: 'roles/storage.objectViewer',
    member: pulumi.interpolate`serviceAccount:${codefarmGen2Reader.email}`,
  },
  { provider },
);
