import * as gcp from '@pulumi/gcp';
import * as pulumi from '@pulumi/pulumi';
import { production, solutionBaselineServices, solutionProject } from '../convention.ts';
import {
  commandDeck,
  commandDeckBaseProvisioner,
  commandDeckFolder,
  commandDeckReader,
} from './base.ts';

// One environment for now, which the base stack manages the contents of, as Command deck has no app
// stack
const environment = solutionProject(
  commandDeck,
  commandDeckFolder,
  production.code,
  production.name,
);

const { project, provider } = environment;

const baselineServices = solutionBaselineServices(`command-deck-${production.code}`, environment);

new gcp.projects.IAMMember(
  'command-deck-base-provisioner-production-owner',
  {
    project: project.projectId,
    role: 'roles/owner',
    member: pulumi.interpolate`serviceAccount:${commandDeckBaseProvisioner.email}`,
  },
  { provider },
);

new gcp.projects.IAMMember(
  'command-deck-reader-production-viewer',
  {
    project: project.projectId,
    role: 'roles/viewer',
    member: pulumi.interpolate`serviceAccount:${commandDeckReader.email}`,
  },
  { provider },
);

// Lets the reader preview through providers that count requests against the project
new gcp.projects.IAMMember(
  'command-deck-reader-production-service-usage',
  {
    project: project.projectId,
    role: 'roles/serviceusage.serviceUsageConsumer',
    member: pulumi.interpolate`serviceAccount:${commandDeckReader.email}`,
  },
  { provider },
);

// Lets the reader preview the IAM that Command deck's stacks manage, which viewers can't see
new gcp.projects.IAMMember(
  'command-deck-reader-production-security-reviewer',
  {
    project: project.projectId,
    role: 'roles/iam.securityReviewer',
    member: pulumi.interpolate`serviceAccount:${commandDeckReader.email}`,
  },
  { provider },
);

/**
 * Deploys `command-deck` from its `main` branch into the namespace, which it may edit; declared
 * here, as the cluster's IAM needs it to exist; the base stack, which owns the project, trusts it
 * and lets it push images.
 */
export const commandDeckProductionDeployer = new gcp.serviceaccount.Account(
  'command-deck-production-deployer',
  { project: project.projectId, accountId: 'deployer', displayName: 'Deployer' },
  { provider, dependsOn: baselineServices },
);

export const commandDeckProductionProject = project;
