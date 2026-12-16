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
import {
  codefarmGen2BaseProject,
  codefarmGen2BaseProvisioner,
  codefarmGen2BaseStateBucket,
  codefarmGen2Reader,
} from './solutions/codefarmGen2/base.ts';
import { codefarmGen2ProductionProject } from './solutions/codefarmGen2/environments.ts';
import './solutions/codefarmGen2/hosting.ts';
import {
  commandDeckBaseProject,
  commandDeckBaseProvisioner,
  commandDeckBaseStateBucket,
  commandDeckReader,
} from './solutions/commandDeck/base.ts';
import { commandDeckProductionProject } from './solutions/commandDeck/environments.ts';
import './solutions/commandDeck/hosting.ts';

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

export const codefarmGen2 = {
  projectIds: {
    production: codefarmGen2ProductionProject.projectId,
    base: codefarmGen2BaseProject.projectId,
  },
  serviceAccounts: {
    baseProvisioner: codefarmGen2BaseProvisioner.email,
    reader: codefarmGen2Reader.email,
  },
  baseStateBucketUrl: codefarmGen2BaseStateBucket.url,
};

export const commandDeck = {
  projectIds: {
    production: commandDeckProductionProject.projectId,
    base: commandDeckBaseProject.projectId,
  },
  serviceAccounts: {
    baseProvisioner: commandDeckBaseProvisioner.email,
    reader: commandDeckReader.email,
  },
  baseStateBucketUrl: commandDeckBaseStateBucket.url,
};
