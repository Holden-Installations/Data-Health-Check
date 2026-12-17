/* Data Health Check — dhc-access-matrix.js
 * The default role and board access matrix for the Access tab: roles, board types and the level
 * each role needs (G read and write, A read only, R no access). Admins can change it in the app; their
 * changes are saved in monday storage and override this default.
 */
'use strict';

window.DQ_RBAC = {
 "source": "Role and board access matrix",
 "legend": {
  "G": "Read and write",
  "A": "Read only",
  "R": "No access"
 },
 "roles": [
  {
   "id": "r01",
   "group": "Operations",
   "name": "Projects Director"
  },
  {
   "id": "r02",
   "group": "Operations",
   "name": "RCM"
  },
  {
   "id": "r03",
   "group": "Operations",
   "name": "PM"
  },
  {
   "id": "r04",
   "group": "Operations",
   "name": "Site Supervisor"
  },
  {
   "id": "r05",
   "group": "Commercial",
   "name": "Commercial Manager"
  },
  {
   "id": "r06",
   "group": "Commercial",
   "name": "Quantity Surveyor"
  },
  {
   "id": "r07",
   "group": "Commercial",
   "name": "Commercial Assistant"
  },
  {
   "id": "r08",
   "group": "Design",
   "name": "Design Manager"
  },
  {
   "id": "r09",
   "group": "Design",
   "name": "Design Lead"
  },
  {
   "id": "r10",
   "group": "Design",
   "name": "Design Technician"
  },
  {
   "id": "r11",
   "group": "Design",
   "name": "Document Controller"
  },
  {
   "id": "r12",
   "group": "HSEQ",
   "name": "HSEQ Officer"
  }
 ],
 "boards": [
  {
   "key": "b01",
   "group": "Portfolio",
   "name": "Projects"
  },
  {
   "key": "b02",
   "group": "Portfolio",
   "name": "Escalations"
  },
  {
   "key": "b03",
   "group": "Portfolio",
   "name": "Client Register"
  },
  {
   "key": "b04",
   "group": "Portfolio",
   "name": "Events"
  },
  {
   "key": "b05",
   "group": "Programme",
   "name": "Programme Template",
   "note": "one board per project"
  },
  {
   "key": "b06",
   "group": "Design",
   "name": "Call-Offs"
  },
  {
   "key": "b07",
   "group": "Design",
   "name": "Packages"
  },
  {
   "key": "b08",
   "group": "Design",
   "name": "Requests for Information"
  },
  {
   "key": "b09",
   "group": "Design",
   "name": "Revisions"
  },
  {
   "key": "b10",
   "group": "Design",
   "name": "O&M Documentation"
  },
  {
   "key": "b11",
   "group": "Commercial",
   "name": "Suppliers"
  },
  {
   "key": "b12",
   "group": "Commercial",
   "name": "Goods Received"
  },
  {
   "key": "b13",
   "group": "Commercial",
   "name": "Supplier Selection"
  },
  {
   "key": "b14",
   "group": "Commercial",
   "name": "Material Order"
  },
  {
   "key": "b15",
   "group": "Commercial",
   "name": "Variation Orders"
  },
  {
   "key": "b16",
   "group": "Commercial",
   "name": "Purchase Orders"
  },
  {
   "key": "b17",
   "group": "Commercial",
   "name": "Invoices"
  },
  {
   "key": "b30",
   "group": "Commercial",
   "name": "Tenders"
  },
  {
   "key": "b18",
   "group": "Health & Safety",
   "name": "Site Performance"
  },
  {
   "key": "b19",
   "group": "Health & Safety",
   "name": "Workers"
  },
  {
   "key": "b20",
   "group": "Health & Safety",
   "name": "Weekly Labour"
  },
  {
   "key": "b21",
   "group": "Health & Safety",
   "name": "Site Activity"
  },
  {
   "key": "b22",
   "group": "Health & Safety",
   "name": "Lagging indicator"
  },
  {
   "key": "b23",
   "group": "Health & Safety",
   "name": "Corrective Actions"
  },
  {
   "key": "b24",
   "group": "Health & Safety",
   "name": "Subcontractors"
  },
  {
   "key": "b25",
   "group": "Quality",
   "name": "Check Sheets"
  },
  {
   "key": "b26",
   "group": "Quality",
   "name": "Handovers"
  },
  {
   "key": "b27",
   "group": "Quality",
   "name": "Benchmark"
  },
  {
   "key": "b28",
   "group": "Quality",
   "name": "Internal Snagging"
  },
  {
   "key": "b29",
   "group": "Quality",
   "name": "Corrective Actions"
  },
  {
   "key": "b31",
   "group": "Reporting Hub",
   "name": "Leadership Reporting"
  },
  {
   "key": "b32",
   "group": "Reporting Hub",
   "name": "Client Reporting"
  }
 ],
 "cells": {
  "r01": "GGGGGAAAAAAAAAAAAGAAAAAAAAAAAAGG",
  "r02": "GGGGGAAAAAGGAAGAAGGAAAAAAAAAAAGG",
  "r03": "GARRGAAAAAAGAAGAARGAGGGGGGGGGGAG",
  "r04": "RRRRGRRRRRRGRARRRRGGGGGGAGGGGGRR",
  "r05": "AGAAGGAAAAGGGGGGGARRRRRRARRRAAGG",
  "r06": "RARAAGARRRGGGGGGGRRRRRRRARRRARRG",
  "r07": "RRRRRRRRRRGGGGGGARRRRRRRARRRRRRR",
  "r08": "AGAAGGGGGAAAAAAARAARRARRAAAAAAGG",
  "r09": "RARAAGGGGAAAAARRRRARRARRAAAAARRG",
  "r10": "RRRRRAAAAARRRRRRRRRRRRRRRRRAARRR",
  "r11": "RRRARGGGGGAARARARGARRARRRAGAARRR",
  "r12": "AARRARRRRRRRRRRRRRGGGGGGGGGGGGGG"
 }
};
