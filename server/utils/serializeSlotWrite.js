// In the single Express server, booking and availability changes must see each
// other's completed writes before checking whether a slot is free to use or remove.
let lastWrite = Promise.resolve();

module.exports = function serializeSlotWrite(handler) {
    return function (req, res, next) {
        const write = lastWrite.then(() => handler(req, res));
        lastWrite = write.catch(() => {});
        return write.catch(next);
    };
};
