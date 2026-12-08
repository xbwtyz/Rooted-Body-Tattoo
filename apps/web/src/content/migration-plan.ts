// Planning inventory only. No redirect is activated by this module.
export type MigrationEntry=Readonly<{source:string;destination:string|null;status:"review"|"blocked";reason:string}>;
export const migrationPlan:readonly MigrationEntry[]=[
 {source:"/blank-4",destination:"/artists/sara-berlin",status:"review",reason:"Artist biography and FAQ destinations need approval."},
 {source:"/sara-booking-seattle",destination:"/booking",status:"blocked",reason:"Real booking must be qualified before cutover."},
 {source:"/sara-inquiry",destination:"/booking/request",status:"blocked",reason:"Request route and policy are not implemented."},
 {source:"/intake-form",destination:null,status:"blocked",reason:"Sensitive intake requires private architecture and legal review."},
 {source:"/aftercare",destination:"/information/aftercare",status:"blocked",reason:"Guidance must be approved before publication."},
 {source:"/copy-of-tattoo",destination:"/artists",status:"review",reason:"Confirm old location references and intended destination."},
 {source:"/event",destination:null,status:"review",reason:"Confirm archive or retirement."},
];
export const migrationRedirectsEnabled=false;
