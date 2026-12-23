import { projectService } from '@medusa/infra-common/utils/projectService';
import { ownQuota, platformProject, provider } from './project.ts';

/** Enables an API in the platform project, which is billed for its own requests. */
function platformService(service: string) {
  return projectService('platform', platformProject.projectId, service, {
    provider,
    dependsOn: ownQuota,
  });
}

/** For the cluster's service accounts and roles. */
export const iamApi = platformService('iam.googleapis.com');

/** For the network, the load balancer and its static IP. */
export const computeApi = platformService('compute.googleapis.com');

/** For the shared cluster. */
export const containerApi = platformService('container.googleapis.com');

/** For the `internal.medusa.software` zone. */
export const dnsApi = platformService('dns.googleapis.com');

/** For the solutions' certificates, which the shared Gateway serves from one map. */
export const certificateManagerApi = platformService('certificatemanager.googleapis.com');

/** For signing people in before a request reaches the cluster. */
export const iapApi = platformService('iap.googleapis.com');

/** For impersonating the AI assistants' service accounts. */
export const iamCredentialsApi = platformService('iamcredentials.googleapis.com');

/** For the AI assistants, which look the organization's resources up in it. */
export const cloudAssetApi = platformService('cloudasset.googleapis.com');
