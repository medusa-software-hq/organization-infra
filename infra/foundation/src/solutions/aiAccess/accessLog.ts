import { projectService } from '@medusa/infra-common/utils/projectService';
import * as gcp from '@pulumi/gcp';
import * as pulumi from '@pulumi/pulumi';
import { primaryLocation } from '../../organization.ts';
import { loggingApi, platformProject, platformProvider } from '../../platform/index.ts';
import { aiAccessNamespace } from './hosting.ts';
import { aiAccessProject, provider, services } from './project.ts';

const aiAccessLoggingApi = projectService(
  'ai-access-p',
  aiAccessProject.projectId,
  'logging.googleapis.com',
  {
    provider,
    dependsOn: services,
  },
);

/**
 * The brokers' access log: who asked for a token, and how it went. A copy in AI Access' own
 * project, as every solution's pods log to the Platform project, whose logs the manager, which
 * shows this one, shouldn't read.
 */
const accessLog = new gcp.logging.ProjectBucketConfig(
  'ai-access-access-log',
  {
    project: aiAccessProject.projectId,
    location: primaryLocation,
    bucketId: 'access',
    description: "The brokers' access log",
    retentionDays: 30,
  },
  { provider, dependsOn: [aiAccessLoggingApi] },
);

const sink = new gcp.logging.ProjectSink(
  'ai-access-access-log',
  {
    project: platformProject.projectId,
    name: 'ai-access-access-log',
    description: "Copies the AI Access brokers' access log to their own project",
    destination: pulumi.interpolate`logging.googleapis.com/${accessLog.id}`,
    filter: [
      'resource.type="k8s_container"',
      `resource.labels.namespace_name="${aiAccessNamespace}"`,
      'jsonPayload.event="access"',
    ].join(' AND '),
    uniqueWriterIdentity: true,
  },
  { provider: platformProvider, dependsOn: [loggingApi] },
);

new gcp.projects.IAMMember(
  'ai-access-access-log-writer',
  {
    project: aiAccessProject.projectId,
    role: 'roles/logging.bucketWriter',
    member: sink.writerIdentity,
  },
  { provider },
);
