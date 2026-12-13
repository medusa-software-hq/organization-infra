import * as gcp from '@pulumi/gcp';
import * as pulumi from '@pulumi/pulumi';
import { production, solutionBaselineServices, solutionProject } from '../convention.ts';
import {
  codefarmGen2,
  codefarmGen2BaseProvisioner,
  codefarmGen2Folder,
  codefarmGen2Reader,
} from './base.ts';

// One environment for now, which the base stack manages the contents of, as gen2 has no app stack
const environment = solutionProject(
  codefarmGen2,
  codefarmGen2Folder,
  production.code,
  production.name,
);

const { project, provider } = environment;

solutionBaselineServices(`codefarm-gen2-${production.code}`, environment);

new gcp.projects.IAMMember(
  'codefarm-gen2-base-provisioner-production-owner',
  {
    project: project.projectId,
    role: 'roles/owner',
    member: pulumi.interpolate`serviceAccount:${codefarmGen2BaseProvisioner.email}`,
  },
  { provider },
);

new gcp.projects.IAMMember(
  'codefarm-gen2-reader-production-viewer',
  {
    project: project.projectId,
    role: 'roles/viewer',
    member: pulumi.interpolate`serviceAccount:${codefarmGen2Reader.email}`,
  },
  { provider },
);

// Lets the reader preview through providers that count requests against the project
new gcp.projects.IAMMember(
  'codefarm-gen2-reader-production-service-usage',
  {
    project: project.projectId,
    role: 'roles/serviceusage.serviceUsageConsumer',
    member: pulumi.interpolate`serviceAccount:${codefarmGen2Reader.email}`,
  },
  { provider },
);

// Lets the reader preview the IAM that gen2's stacks manage, which viewers can't see
new gcp.projects.IAMMember(
  'codefarm-gen2-reader-production-security-reviewer',
  {
    project: project.projectId,
    role: 'roles/iam.securityReviewer',
    member: pulumi.interpolate`serviceAccount:${codefarmGen2Reader.email}`,
  },
  { provider },
);

export const codefarmGen2ProductionProject = project;
