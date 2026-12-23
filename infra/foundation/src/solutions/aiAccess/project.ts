import type { GithubRepository } from '@medusa/infra-common/rootGithubPool';
import { pulumiStateBucket } from '@medusa/infra-common/utils/pulumiStateBucket';
import * as gcp from '@pulumi/gcp';
import * as pulumi from '@pulumi/pulumi';
import * as random from '@pulumi/random';
import { primaryLocation, rootGithubPool } from '../../organization.ts';
import {
  production,
  type Solution,
  solutionBaselineServices,
  solutionFolder,
  solutionProject,
} from '../convention.ts';

/**
 * Lets AI assistants exchange their API keys for short-lived tokens of their own service accounts,
 * through their brokers. The bootstrap stack declares those accounts, and the brokers' own.
 */
export const aiAccess: Solution = { id: 'ai-access', name: 'AI Access' };

/** The repository of AI Access: its code and its infrastructure. */
const aiAccessRepository: GithubRepository = {
  name: 'ai-access',
  id: '1508699436',
};

// The only project, with no base one, as there's one environment and nothing to share
const environment = solutionProject(
  aiAccess,
  solutionFolder(aiAccess),
  production.code,
  production.name,
);

export const aiAccessProject = environment.project;

export const { provider } = environment;

export const services = solutionBaselineServices(`ai-access-${production.code}`, environment);

/**
 * Applies AI Access' stacks, and is the only one that deploys into its namespace: whoever does can
 * get the assistants' tokens.
 */
export const aiAccessProvisioner = new gcp.serviceaccount.Account(
  'ai-access-provisioner',
  { project: aiAccessProject.projectId, accountId: 'provisioner', displayName: 'Provisioner' },
  { provider, dependsOn: services },
);

/** Previews AI Access' stacks from pull requests; never writes. */
export const aiAccessReader = new gcp.serviceaccount.Account(
  'ai-access-reader',
  { project: aiAccessProject.projectId, accountId: 'reader', displayName: 'Reader' },
  { provider, dependsOn: services },
);

new gcp.projects.IAMMember(
  'ai-access-provisioner-owner',
  {
    project: aiAccessProject.projectId,
    role: 'roles/owner',
    member: pulumi.interpolate`serviceAccount:${aiAccessProvisioner.email}`,
  },
  { provider },
);

new gcp.projects.IAMMember(
  'ai-access-reader-viewer',
  {
    project: aiAccessProject.projectId,
    role: 'roles/viewer',
    member: pulumi.interpolate`serviceAccount:${aiAccessReader.email}`,
  },
  { provider },
);

// Lets the reader preview through providers that count requests against the project
new gcp.projects.IAMMember(
  'ai-access-reader-service-usage',
  {
    project: aiAccessProject.projectId,
    role: 'roles/serviceusage.serviceUsageConsumer',
    member: pulumi.interpolate`serviceAccount:${aiAccessReader.email}`,
  },
  { provider },
);

// Lets the reader preview the IAM that AI Access' stacks manage, which viewers can't see
new gcp.projects.IAMMember(
  'ai-access-reader-security-reviewer',
  {
    project: aiAccessProject.projectId,
    role: 'roles/iam.securityReviewer',
    member: pulumi.interpolate`serviceAccount:${aiAccessReader.email}`,
  },
  { provider },
);

rootGithubPool.allowRunsOnBranch(
  'ai-access-provisioner-github',
  aiAccessProvisioner,
  aiAccessRepository,
  'main',
  { provider },
);

rootGithubPool.allowRunsOnPullRequests(
  'ai-access-reader-github',
  aiAccessReader,
  aiAccessRepository,
  {
    provider,
  },
);

/** The random suffix of the state bucket name. */
const aiAccessStateBucketSuffix = new random.RandomId('ai-access-state-bucket-suffix', {
  byteLength: 4,
});

/** The bucket holding the Pulumi state of AI Access' stacks. */
export const aiAccessStateBucket = pulumiStateBucket(
  'ai-access-state',
  aiAccessProject.projectId,
  pulumi.interpolate`ai-access-state-${aiAccessStateBucketSuffix.hex}`,
  primaryLocation,
  { provider, dependsOn: services },
);

new gcp.storage.BucketIAMMember(
  'ai-access-reader-state',
  {
    bucket: aiAccessStateBucket.name,
    role: 'roles/storage.objectViewer',
    member: pulumi.interpolate`serviceAccount:${aiAccessReader.email}`,
  },
  { provider },
);
