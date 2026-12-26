// Task book content for the two FTO programs. Keys in saved data are phase-group-item (for example 0-2-1).
// Saved ratings point at positions, so never reorder or delete a skill: edit its text in place, or add new skills at the end of a group list.
// Scope references: Washington DOH 530-173 (approved skills and procedures), National EMS Education Standards, county MPD protocols.
export const BOOKS = {
 "emt": {
  "PHASES": [
   {
    "id": 0,
    "name": "Phase 1 - Orientation",
    "desc": "Observation only. No independent patient care. Rig check, equipment, policies, radio, documentation."
   },
   {
    "id": 1,
    "name": "Phase 2 - Supervised Practice",
    "desc": "Performs with FTO assist / supervision. Must show consistency before advancing."
   },
   {
    "id": 2,
    "name": "Phase 3 - Evaluation",
    "desc": "Leads calls, FTO observes only. Every skill must be Competent (or N/A) to clear."
   }
  ],
  "SKILLS": [
   {
    "cat": "1. Operations",
    "items": [
     [
      "Rig check / Daily inspection",
      "Daily check, inventory, restock"
     ],
     [
      "Radio / Dispatch",
      "Clear radio traffic, county and agency radio procedures, status changes"
     ],
     [
      "Scene safety / PPE / Infection control",
      "BSI, sharps, decon, exposure reporting"
     ],
     [
      "Documentation - ePCR",
      "Accurate chart, times, narrative, WEMSIS data requirements"
     ],
     [
      "Professionalism / HIPAA",
      "Privacy, conduct, chain of command"
     ]
    ]
   },
   {
    "cat": "2. Airway & Breathing",
    "items": [
     [
      "Airway assessment",
      "Position, suction, OPA/NPA"
     ],
     [
      "Oxygen - NC, NRB, BVM",
      "Flow rates, SpO2, titration"
     ],
     [
      "BVM ventilation",
      "Rate, volume, seal, 1 and 2 rescuer"
     ],
     [
      "CPAP assist",
      "Indications, contraindications, setup and monitoring per county MPD protocol"
     ]
    ]
   },
   {
    "cat": "3. Assessment",
    "items": [
     [
      "Primary assessment",
      "ABCs, LOC, chief complaint, life threats"
     ],
     [
      "Vital signs",
      "BP, HR, RR, SpO2, Temp, BGL, pain"
     ],
     [
      "SAMPLE / OPQRST",
      "History, allergies, meds"
     ],
     [
      "Secondary assessment",
      "Head-to-toe / focused"
     ]
    ]
   },
   {
    "cat": "4. Medical",
    "items": [
     [
      "Cardiac / AED",
      "High-quality CPR, AED, aspirin, nitroglycerin assist (own prescription), 12-lead acquisition and transmission"
     ],
     [
      "Respiratory / Anaphylaxis",
      "Bronchodilator (MDI / nebulizer), epinephrine auto-injector, IM epinephrine per MPD protocol"
     ],
     [
      "Stroke / AMS",
      "Stroke scale (Cincinnati / LAMS per county protocol), BGL, last known well, stroke alert"
     ],
     [
      "Diabetic / Seizure / Overdose",
      "Oral glucose, glucagon per MPD protocol, seizure precautions, intranasal naloxone"
     ]
    ]
   },
   {
    "cat": "5. Trauma",
    "items": [
     [
      "Bleeding control",
      "Direct pressure, hemostatic gauze, wound packing, tourniquet"
     ],
     [
      "Shock recognition",
      "Signs, positioning, rapid transport"
     ],
     [
      "Spinal motion restriction",
      "C-collar, log roll, selective motion restriction per WA protocol"
     ],
     [
      "Splinting",
      "Extremities, PMS checks"
     ],
     [
      "Burns / Environmental",
      "Cooling/warming, transport decision"
     ]
    ]
   },
   {
    "cat": "6. OB / Peds / Special",
    "items": [
     [
      "OB - Delivery / Newborn",
      "Delivery kit, APGAR, warming"
     ],
     [
      "Pediatric assessment",
      "Peds vitals, length-based tape (Broselow), equipment sizing"
     ],
     [
      "Geriatric / Behavioral",
      "De-escalation, fall risk, communication"
     ]
    ]
   },
   {
    "cat": "7. Driving / Scene",
    "items": [
     [
      "Emergency driving",
      "Lights and sirens, defensive driving, due regard, intersections and backing"
     ],
     [
      "Navigation / MDT",
      "Route, staging, size-up"
     ],
     [
      "Lifting / Moving",
      "Stretcher, stair chair, body mechanics"
     ],
     [
      "Scene leadership - Phase 3",
      "Leads, delegates, communicates"
     ]
    ]
   },
   {
    "cat": "8. Resuscitation & Medications",
    "items": [
     [
      "Team cardiac arrest management",
      "Compressor rotation, AED pads, airway, post-ROSC care, roles on scene"
     ],
     [
      "Medication assist and administration",
      "Aspirin, oral glucose, nitroglycerin assist, bronchodilators, epinephrine auto-injector, naloxone, within EMT scope and MPD protocol"
     ],
     [
      "Supraglottic airway (if endorsed)",
      "King / i-gel placement and confirmation. Mark N/A without the endorsement"
     ],
     [
      "Capnography (if authorized)",
      "Waveform reading, ETCO2 trending, per county protocol"
     ]
    ]
   },
   {
    "cat": "9. Special Situations",
    "items": [
     [
      "Mass casualty / START triage",
      "State triage procedures, incident command, tags"
     ],
     [
      "Hazmat awareness / decon",
      "Isolate, deny entry, ERG, request resources"
     ],
     [
      "Behavioral emergencies / restraint",
      "De-escalation, mechanical restraint rules, monitoring"
     ],
     [
      "Consent, refusal and capacity",
      "Implied consent, informed refusal, documentation"
     ],
     [
      "Transfer of care",
      "Verbal report, handoff, ePCR completion, restock"
     ],
     [
      "Traction splint / long bone immobilization",
      "Indications, application, PMS checks"
     ]
    ]
   }
  ]
 },
 "paramedic": {
  "PHASES": [
   {
    "id": 0,
    "name": "Phase 1 - Orientation",
    "desc": "Observation only. No independent ALS care. Rig check, ALS equipment, drug box, protocols, radio, documentation."
   },
   {
    "id": 1,
    "name": "Phase 2 - Supervised Practice",
    "desc": "Performs ALS with FTO assist / supervision. Must show consistency before advancing."
   },
   {
    "id": 2,
    "name": "Phase 3 - Evaluation",
    "desc": "Leads ALS calls, FTO observes only. Every skill must be Competent (or N/A) to clear."
   }
  ],
  "SKILLS": [
   {
    "cat": "1. ALS Operations",
    "items": [
     [
      "ALS rig check / Drug box",
      "Inventory, controlled substance log and seals, expirations, monitor and equipment checks"
     ],
     [
      "Radio / Dispatch / MPD contact",
      "Clear radio, county procedures, medical control contact and orders"
     ],
     [
      "Scene safety / PPE / Infection control",
      "BSI, sharps, decon, exposure reporting"
     ],
     [
      "Documentation - ePCR ALS",
      "Accurate ALS chart, times, narrative, interventions and medications, medical control"
     ],
     [
      "Professionalism / HIPAA",
      "Privacy, conduct, chain of command"
     ]
    ]
   },
   {
    "cat": "2. Advanced Airway",
    "items": [
     [
      "Advanced airway assessment",
      "Difficult airway prediction, positioning, suction, OPA/NPA, BVM"
     ],
     [
      "Endotracheal intubation",
      "Indications, preparation, laryngoscopy, tube confirmation with waveform ETCO2, securing"
     ],
     [
      "Supraglottic airway",
      "King / i-gel placement and confirmation per county protocol"
     ],
     [
      "Surgical airway (cricothyrotomy)",
      "Indications, landmarks, procedure, confirmation"
     ],
     [
      "Ventilator / CPAP / BiPAP",
      "Settings, troubleshooting, SpO2 / ETCO2"
     ]
    ]
   },
   {
    "cat": "3. Cardiology",
    "items": [
     [
      "12-lead acquisition & interpretation",
      "STEMI recognition, transmission, MPD"
     ],
     [
      "Cardiac monitor / Defibrillation",
      "Manual defib, cardioversion, pacing"
     ],
     [
      "Cardiac arrest - ALS",
      "ACLS algorithms, epinephrine, antiarrhythmics, reversible causes (H's and T's), post-ROSC care"
     ],
     [
      "Cardiac medications",
      "Aspirin, nitroglycerin, antiarrhythmics, rate and rhythm control per MPD protocol"
     ]
    ]
   },
   {
    "cat": "4. Vascular Access & Meds",
    "items": [
     [
      "IV / IO access",
      "Peripheral IV, IO, fluid resuscitation"
     ],
     [
      "Medication administration",
      "Rights of medication administration, dose calculation, county protocols, controlled substance documentation"
     ],
     [
      "Push-dose pressors",
      "Preparation, indications, titration, per county MPD protocol"
     ],
     [
      "Fluid and blood product management",
      "Shock and hemorrhage resuscitation, blood products per MPD protocol and training"
     ]
    ]
   },
   {
    "cat": "5. Medical ALS",
    "items": [
     [
      "Respiratory ALS",
      "Nebulized bronchodilators, epinephrine, magnesium, CPAP / BiPAP, intubation decision"
     ],
     [
      "Stroke / AMS ALS",
      "Cincinnati / LAMS, BGL, LKW, stroke alert"
     ],
     [
      "Diabetic / Seizure / Overdose ALS",
      "Dextrose (D10 / D50), glucagon, benzodiazepines, naloxone, airway protection"
     ],
     [
      "Anaphylaxis / Allergic ALS",
      "Epi IM/IV, fluids, airway, steroids/antihistamine"
     ]
    ]
   },
   {
    "cat": "6. Trauma ALS",
    "items": [
     [
      "Bleeding control / Tourniquet",
      "Pressure, tourniquet, wound packing, TXA per protocol"
     ],
     [
      "Shock / Hemorrhage ALS",
      "Recognition, fluids, TXA, rapid transport"
     ],
     [
      "Spinal motion restriction",
      "C-collar, log roll per WA protocol"
     ],
     [
      "Chest trauma / Needle decompression",
      "Tension pneumothorax recognition, needle decompression, finger thoracostomy if authorized by MPD"
     ],
     [
      "Burns / Environmental ALS",
      "Cooling/warming, fluid, pain control, transport"
     ]
    ]
   },
   {
    "cat": "7. OB / Peds / Special ALS",
    "items": [
     [
      "OB - Delivery / Newborn ALS",
      "Delivery kit, APGAR, warming, resuscitation"
     ],
     [
      "Pediatric ALS",
      "Peds vitals, Broselow, dosing, IO, airway"
     ],
     [
      "Geriatric / Behavioral ALS",
      "De-escalation, fall risk, communication, capacity"
     ],
     [
      "Scene leadership - Phase 3",
      "Leads ALS, delegates, communicates, MPD"
     ]
    ]
   },
   {
    "cat": "8. Driving / Scene",
    "items": [
     [
      "Emergency driving",
      "Lights/sirens, defensive, due regard"
     ],
     [
      "Navigation / MDT",
      "Route, staging, size-up"
     ],
     [
      "Lifting / Moving",
      "Stretcher, stair chair, body mechanics"
     ]
    ]
   },
   {
    "cat": "9. Additional ALS",
    "items": [
     [
      "Capnography interpretation",
      "Waveform patterns, ventilation and perfusion trends, intubated and non-intubated"
     ],
     [
      "Pain management and procedural sedation",
      "Analgesic choice and dosing, monitoring, per county protocol"
     ],
     [
      "Pediatric and neonatal resuscitation",
      "PALS / NRP algorithms, weight-based dosing, IO"
     ],
     [
      "Sepsis recognition and alert",
      "Screening criteria, fluids, hospital notification"
     ],
     [
      "Behavioral emergencies / chemical restraint",
      "De-escalation, medication choice, monitoring, restraint documentation"
     ],
     [
      "Mass casualty / triage and incident command",
      "State triage procedures, command roles, communications"
     ],
     [
      "Hazmat / toxicology",
      "Isolation, decontamination, antidotes per county protocol"
     ],
     [
      "Consent, refusal and capacity",
      "Informed refusal, documentation, medical control contact"
     ],
     [
      "Transfer of care",
      "Structured report, handoff, ePCR completion"
     ]
    ]
   }
  ]
 }
};
