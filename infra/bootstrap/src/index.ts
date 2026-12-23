import * as pulumi from '@pulumi/pulumi';
import { claudeAssistant, claudeBroker } from './aiAssistants.ts';
import { bootstrapStateBucket } from './bootstrap.ts';
import { foundationProvisioner, foundationReader, foundationStateBucket } from './foundation.ts';
import { rootGithubPool } from './github.ts';
import { rootProject } from './rootProject.ts';
import './access.ts';
import './organizationPolicies.ts';

export const rootProjectId = rootProject.projectId;

export const bootstrapStateBucketUrl = pulumi.interpolate`gs://${bootstrapStateBucket.name}`;

export const foundationStateBucketUrl = pulumi.interpolate`gs://${foundationStateBucket.name}`;

export const githubActionsProviderName = rootGithubPool.providerName;

export const foundationReaderEmail = foundationReader.email;

export const foundationProvisionerEmail = foundationProvisioner.email;

export const claudeAssistantEmail = claudeAssistant.email;

export const claudeBrokerEmail = claudeBroker.email;
