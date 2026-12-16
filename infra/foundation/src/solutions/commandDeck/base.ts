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

/** An internal helper app and its API: its own folder, projects, namespace and hostnames. */
export const commandDeck: Solution = { id: 'command-deck', name: 'Command deck' };

/** The repository of Command deck's infrastructure: its base stack. */
export const commandDeckInfraRepository: GithubRepository = {
  name: 'command-deck-gen1-infra',
  id: '1499094402',
};

export const commandDeckFolder = solutionFolder(commandDeck);

/** The base stack's project, for what the environments share, like images; `x` for "cross-environment". */
export const commandDeckBase = solutionProject(commandDeck, commandDeckFolder, 'x', 'base');

export const commandDeckBaseProject = commandDeckBase.project;

const { provider } = commandDeckBase;

const baseServices = solutionBaselineServices('command-deck-x', commandDeckBase);

/** Applies the base stack. */
export const commandDeckBaseProvisioner = new gcp.serviceaccount.Account(
  'command-deck-base-provisioner',
  {
    project: commandDeckBaseProject.projectId,
    accountId: 'base-provisioner',
    displayName: 'Base provisioner',
  },
  { provider, dependsOn: baseServices },
);

/** Previews Command deck's stacks from pull requests; never writes. */
export const commandDeckReader = new gcp.serviceaccount.Account(
  'command-deck-reader',
  { project: commandDeckBaseProject.projectId, accountId: 'reader', displayName: 'Reader' },
  { provider, dependsOn: baseServices },
);

new gcp.projects.IAMMember(
  'command-deck-base-provisioner-owner',
  {
    project: commandDeckBaseProject.projectId,
    role: 'roles/owner',
    member: pulumi.interpolate`serviceAccount:${commandDeckBaseProvisioner.email}`,
  },
  { provider },
);

new gcp.projects.IAMMember(
  'command-deck-reader-base-viewer',
  {
    project: commandDeckBaseProject.projectId,
    role: 'roles/viewer',
    member: pulumi.interpolate`serviceAccount:${commandDeckReader.email}`,
  },
  { provider },
);

// Lets the reader preview the IAM that Command deck's stacks manage, which viewers can't see
new gcp.projects.IAMMember(
  'command-deck-reader-base-security-reviewer',
  {
    project: commandDeckBaseProject.projectId,
    role: 'roles/iam.securityReviewer',
    member: pulumi.interpolate`serviceAccount:${commandDeckReader.email}`,
  },
  { provider },
);

rootGithubPool.allowRunsOnBranch(
  'command-deck-base-provisioner-github',
  commandDeckBaseProvisioner,
  commandDeckInfraRepository,
  'main',
  { provider },
);

rootGithubPool.allowRunsOnPullRequests(
  'command-deck-reader-github',
  commandDeckReader,
  commandDeckInfraRepository,
  { provider },
);

/** The random suffix of the base state bucket name. */
const commandDeckBaseStateBucketSuffix = new random.RandomId(
  'command-deck-base-state-bucket-suffix',
  { byteLength: 4 },
);

export const commandDeckBaseStateBucket = pulumiStateBucket(
  'command-deck-base-state',
  commandDeckBaseProject.projectId,
  pulumi.interpolate`command-deck-base-state-${commandDeckBaseStateBucketSuffix.hex}`,
  primaryLocation,
  { provider, dependsOn: baseServices },
);

new gcp.storage.BucketIAMMember(
  'command-deck-reader-base-state',
  {
    bucket: commandDeckBaseStateBucket.name,
    role: 'roles/storage.objectViewer',
    member: pulumi.interpolate`serviceAccount:${commandDeckReader.email}`,
  },
  { provider },
);
