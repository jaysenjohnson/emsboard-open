// Unit types shared by the Fleet page and the checklist settings. The value is what the server stores on a unit.
export const FLEET_TYPES = [['AMBULANCE', 'Ambulance'], ['WHEELCHAIR', 'Wheelchair'], ['SUV', 'SUV / Supervisor'], ['RESCUE', 'Rescue'], ['OTHER', 'Other']];
export const fleetTypeLabel = (v) => (FLEET_TYPES.find((t) => t[0] === v) || [v, v])[1];
