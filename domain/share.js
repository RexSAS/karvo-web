// Asking to share Karvo, as Android onboarding/ShareAsk.kt.
const SHARE_ASK_LESSONS = 10;

/** 'ten' | 'many' | null: what to ask after [added] new lessons brought the total to [total]; nothing ever again once [asked]. */
export const shareAsk = (total, added, asked) => asked || added <= 0 || total < SHARE_ASK_LESSONS ? null : total - added < SHARE_ASK_LESSONS ? 'ten' : 'many';
