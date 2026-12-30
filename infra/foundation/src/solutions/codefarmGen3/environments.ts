import * as gcp from '@pulumi/gcp';
import * as pulumi from '@pulumi/pulumi';
import { production, solutionBaselineServices, solutionProject } from '../convention.ts';
import {
  codefarmGen3,
  codefarmGen3BaseProvisioner,
  codefarmGen3Folder,
  codefarmGen3Reader,
} from './base.ts';

// One environment for now, which the base stack manages the contents of, as gen3 has no app stack
const environment = solutionProject(
  codefarmGen3,
  codefarmGen3Folder,
  production.code,
  production.name,
);

const { project, provider } = environment;

const baselineServices = solutionBaselineServices(`codefarm-gen3-${production.code}`, environment);

new gcp.projects.IAMMember(
  'codefarm-gen3-base-provisioner-production-owner',
  {
    project: project.projectId,
    role: 'roles/owner',
    member: pulumi.interpolate`serviceAccount:${codefarmGen3BaseProvisioner.email}`,
  },
  { provider },
);

new gcp.projects.IAMMember(
  'codefarm-gen3-reader-production-viewer',
  {
    project: project.projectId,
    role: 'roles/viewer',
    member: pulumi.interpolate`serviceAccount:${codefarmGen3Reader.email}`,
  },
  { provider },
);

// Lets the reader preview through providers that count requests against the project
new gcp.projects.IAMMember(
  'codefarm-gen3-reader-production-service-usage',
  {
    project: project.projectId,
    role: 'roles/serviceusage.serviceUsageConsumer',
    member: pulumi.interpolate`serviceAccount:${codefarmGen3Reader.email}`,
  },
  { provider },
);

// Lets the reader preview the IAM that gen3's stacks manage, which viewers can't see
new gcp.projects.IAMMember(
  'codefarm-gen3-reader-production-security-reviewer',
  {
    project: project.projectId,
    role: 'roles/iam.securityReviewer',
    member: pulumi.interpolate`serviceAccount:${codefarmGen3Reader.email}`,
  },
  { provider },
);

/**
 * Deploys `codefarm` from its `trunk/gen3` branch into the namespace, which it may edit; declared
 * here, as the cluster's IAM needs it to exist; the base stack, which owns the project, trusts it
 * and lets it push images.
 */
export const codefarmGen3ProductionDeployer = new gcp.serviceaccount.Account(
  'codefarm-gen3-production-deployer',
  { project: project.projectId, accountId: 'deployer', displayName: 'Deployer' },
  { provider, dependsOn: baselineServices },
);

export const codefarmGen3ProductionProject = project;
