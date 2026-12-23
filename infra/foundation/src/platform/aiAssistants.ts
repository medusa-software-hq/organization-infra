import * as gcp from '@pulumi/gcp';
import * as pulumi from '@pulumi/pulumi';
import { cloudAssetApi, iamApi, iamCredentialsApi } from './apis.ts';
import { platformProject, provider } from './project.ts';

/**
 * What Claude acts as in Google Cloud. The bootstrap stack grants it the AI assistants' read-only
 * roles in the organization, which the foundation may not.
 */
export const claudeAssistant = new gcp.serviceaccount.Account(
  'platform-ai-assistant-claude',
  {
    project: platformProject.projectId,
    accountId: 'ai-assistant-claude',
    displayName: 'AI Assistant: Claude',
  },
  { provider, dependsOn: [iamApi, iamCredentialsApi, cloudAssetApi] },
);

// Lets it count its requests against the platform project, as some APIs need, like Cloud Asset
new gcp.projects.IAMMember(
  'platform-ai-assistant-claude-service-usage',
  {
    project: platformProject.projectId,
    role: 'roles/serviceusage.serviceUsageConsumer',
    member: pulumi.interpolate`serviceAccount:${claudeAssistant.email}`,
  },
  { provider },
);
