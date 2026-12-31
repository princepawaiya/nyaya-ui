export const choices = {
 title:["Hon’ble Justice","Justice (Retd.)","Mr.","Ms.","Dr.","Prof. (Dr.)","Prof.","Other"],
 category:["Former Supreme Court Judge","Former High Court Judge","Retired Judicial Officer","Senior Advocate","Advocate","Academic","Domain Expert","Other"],
 qualification:["LL.B.","LL.M.","Ph.D.","LL.D.","Chartered Accountant","Company Secretary","Other"],
 barStatus:["Enrolled","Not applicable","Not yet verified"],
 contactPreference:["Email","Phone","Postal"],
 panel:["Bulk Arbitrator","Arbitrator above 15 years professional experience","Arbitrator less than 15 years","Mediator"],
 specialization:["Commercial","Banking and Finance","Construction and Infrastructure","International","Corporate and Insolvency","Consumer","Other"],
} as const;
export const profileFields = [
 "title","firstName","middleName","lastName","displayName","email","phone","alternatePhone","address","postalAddress","city","state","pinCode","country","nationality","dob",
 "pan","category","qualification","otherQualification","barStatus","barCouncil","barRegistration","barEnrollmentDate","organisation","designation","experienceYears","specialization","experienceSummary","languages","panel","contactPreference",
 "recommendedBy","recommenderCapacity","recommendationDate","recommendationReasons",
] as const;
export type ProfileField=typeof profileFields[number];
export type InvitationProfile=Partial<Record<ProfileField,string>>;
