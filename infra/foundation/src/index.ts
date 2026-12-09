import { organization } from './organization.ts';
import {
  cluster,
  clusterNode,
  gatewayAddress,
  internalZone,
  platformProject,
  sharedGateway,
} from './platform/index.ts';
import {
  codefarmBaseProject,
  codefarmBaseProvisioner,
  codefarmBaseStateBucket,
  codefarmReader,
} from './solutions/codefarm/base.ts';
import {
  codefarmProductionProject,
  codefarmStagingProject,
} from './solutions/codefarm/environments.ts';
import './solutions/codefarm/hosting.ts';

export const organizationId = organization.orgId;

export const platformProjectId = platformProject.projectId;

export const platform = {
  cluster: { name: cluster.name, location: cluster.location },
  clusterNodeServiceAccount: clusterNode.email,
  gatewayAddress: gatewayAddress.address,
  /** What solutions' HTTPRoutes name as their parent. */
  sharedGateway,
  /** For the NS records that delegate the zone from the organization's Cloudflare zone. */
  internalNameServers: internalZone.nameServers,
};

export const codefarm = {
  projectIds: {
    production: codefarmProductionProject.projectId,
    staging: codefarmStagingProject.projectId,
    base: codefarmBaseProject.projectId,
  },
  serviceAccounts: {
    baseProvisioner: codefarmBaseProvisioner.email,
    reader: codefarmReader.email,
  },
  baseStateBucketUrl: codefarmBaseStateBucket.url,
};
