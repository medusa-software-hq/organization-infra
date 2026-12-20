import { type Solution, solutionFolder } from '../convention.ts';

/** Codefarm's first generation, which gen2 replaces; being torn down. */
const codefarm: Solution = { id: 'codefarm', name: 'Codefarm', retiring: true };

// Kept until its deleted projects are gone for good, about 30 days on, as GCP won't delete a folder
// that still holds projects pending deletion
solutionFolder(codefarm);
